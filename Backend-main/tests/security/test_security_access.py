import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework.exceptions import ValidationError

from billing.models import Invoice
from students.models import Guardian, Student
from students.services import provision_guardian_login
from tenants.models import Membership
from users.models import User


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def student_user(tenant):
    user = User.objects.create_user(phone="998905550001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    return user


@pytest.mark.django_db
@pytest.mark.parametrize("path", ["invoices", "subscriptions"])
def test_student_without_card_sees_no_billing_rows(tenant, student_user, path):
    other = Student.objects.create(tenant=tenant, full_name="Other", phone="998905550002")
    Invoice.objects.create(
        tenant=tenant, number="X-1", student=other, amount="10.00", due_at=timezone.now()
    )
    from billing.models import StudentSubscription, SubscriptionPlan

    plan = SubscriptionPlan.objects.create(tenant=tenant, name="P", billing_type="monthly", price="10.00")
    StudentSubscription.objects.create(
        tenant=tenant, student=other, plan=plan, starts_on=timezone.localdate(), ends_on=timezone.localdate()
    )
    response = client_for(student_user, tenant).get(f"/api/v1/{path}")
    assert response.status_code == 200
    data = response.json()
    rows = data["results"] if isinstance(data, dict) else data
    assert rows == []


@pytest.mark.django_db
def test_guardian_login_does_not_unblock_disabled_account(tenant):
    user = User.objects.create_user(phone="998905550003", password="StrongPass123")
    user.is_active = False
    user.save()
    guardian = Guardian.objects.create(tenant=tenant, full_name="Blocked P", phone="998905550003")
    with pytest.raises(ValidationError):
        provision_guardian_login(guardian, "TempPass12345")
    user.refresh_from_db()
    assert user.is_active is False


@pytest.mark.django_db
def test_deleting_student_removes_student_membership(api_client, tenant, student_user):
    student = Student.objects.create(
        tenant=tenant, full_name="Gone", phone="998905550004", user=student_user
    )
    assert api_client.delete(f"/api/v1/students/{student.id}").status_code == 204
    assert not Membership.objects.filter(tenant=tenant, user=student_user).exists()


@pytest.mark.django_db
def test_deleting_guardian_removes_parent_access(api_client, tenant):
    guardian = Guardian.objects.create(tenant=tenant, full_name="Par", phone="998905550005")
    assert api_client.post(f"/api/v1/guardians/{guardian.id}/access").status_code == 200
    guardian.refresh_from_db()
    user = guardian.user
    assert Membership.objects.filter(tenant=tenant, user=user).exists()
    assert api_client.delete(f"/api/v1/guardians/{guardian.id}").status_code == 204
    assert not Membership.objects.filter(tenant=tenant, user=user).exists()


@pytest.mark.django_db
def test_student_does_not_see_admin_notes(api_client, tenant, student_user):
    student = Student.objects.create(
        tenant=tenant, full_name="Me", phone="998905550006", user=student_user, notes="secret"
    )
    own = client_for(student_user, tenant).get(f"/api/v1/students/{student.id}")
    assert own.status_code == 200
    assert "notes" not in own.json()
    admin = api_client.get(f"/api/v1/students/{student.id}")
    assert admin.json()["notes"] == "secret"


def test_payment_webhook_is_throttled():
    from billing.views import PaymentWebhookView

    assert PaymentWebhookView.throttle_classes
    throttle = PaymentWebhookView.throttle_classes[0]
    assert throttle.scope == "payment_webhook"
    assert throttle.rate == "120/min"
