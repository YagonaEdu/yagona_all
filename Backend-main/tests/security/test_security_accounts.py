import importlib

import pytest
from django.apps import apps
from django.test import override_settings
from django.urls import clear_url_caches, reverse
from django.utils import timezone
from rest_framework.test import APIClient

from billing.models import Invoice
from students.models import Guardian, Student
from students.services import provision_guardian_login, provision_student_login
from tenants.models import Membership, Tenant
from tenants.services import provision_center
from users.models import User


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def member(tenant, role, phone):
    user = User.objects.create_user(phone=phone, password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=role)
    return user


# --- 14: forced change of a temporary password ---------------------------------------------


@pytest.mark.django_db
def test_must_change_password_defaults_to_false():
    user = User.objects.create_user(phone="998907770001", password="StrongPass123")
    assert user.must_change_password is False


@pytest.mark.django_db
def test_new_student_login_must_change_password(tenant):
    student = Student.objects.create(tenant=tenant, full_name="New S", phone="998907770002")
    user = provision_student_login(student)
    user.refresh_from_db()
    assert user.must_change_password is True


@pytest.mark.django_db
def test_new_guardian_login_must_change_password(tenant):
    guardian = Guardian.objects.create(tenant=tenant, full_name="New G", phone="998907770003")
    user = provision_guardian_login(guardian, "TempPass12345")
    user.refresh_from_db()
    assert user.must_change_password is True


@pytest.mark.django_db
def test_owner_account_from_platform_must_change_password():
    tenant, _owner, _pw = provision_center(name="Gamma", owner_phone="998907770004", owner_password="OwnerPass123")
    owner = Membership.objects.get(tenant=tenant, role=Membership.Role.OWNER).user
    assert owner.must_change_password is True


@pytest.mark.django_db
def test_changing_own_password_clears_flag(tenant):
    user = member(tenant, Membership.Role.STUDENT, "998907770005")
    user.must_change_password = True
    user.save()
    response = client_for(user, tenant).post(
        "/api/v1/me/password",
        {"current_password": "StrongPass123", "new_password": "BrandNewPass456"},
        format="json",
    )
    assert response.status_code in (200, 204), response.content
    user.refresh_from_db()
    assert user.must_change_password is False


@pytest.mark.django_db
def test_me_exposes_flag_read_only(tenant):
    user = member(tenant, Membership.Role.STUDENT, "998907770006")
    user.must_change_password = True
    user.save()
    client = client_for(user, tenant)
    assert client.get("/api/v1/me").json()["must_change_password"] is True
    client.patch("/api/v1/me", {"must_change_password": False}, format="json")
    user.refresh_from_db()
    assert user.must_change_password is True


# --- 15: a centre does not overwrite someone else's password -------------------------------


@pytest.mark.django_db
def test_student_of_other_centre_keeps_own_password(tenant, other_tenant):
    user = User.objects.create_user(phone="998907770010", password="MyOwnPassword1")
    user.last_login = timezone.now()
    user.save()
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name="Shared", phone="998907770010")
    linked = provision_student_login(student)
    linked.refresh_from_db()
    assert linked.pk == user.pk
    assert linked.check_password("MyOwnPassword1")
    assert not getattr(linked, "temporary_password_set", False)
    assert linked.must_change_password is False
    assert Membership.objects.filter(tenant=tenant, user=user).exists()


@pytest.mark.django_db
def test_logged_in_account_without_centre_keeps_password_for_student(tenant):
    user = User.objects.create_user(phone="998907770011", password="MyOwnPassword1")
    user.last_login = timezone.now()
    user.save()
    student = Student.objects.create(tenant=tenant, full_name="Loose", phone="998907770011")
    linked = provision_student_login(student)
    linked.refresh_from_db()
    assert linked.check_password("MyOwnPassword1")
    assert not getattr(linked, "temporary_password_set", False)


@pytest.mark.django_db
def test_never_logged_in_account_gets_temporary_password(tenant):
    User.objects.create_user(phone="998907770012", password=None)
    student = Student.objects.create(tenant=tenant, full_name="Fresh", phone="998907770012")
    linked = provision_student_login(student)
    assert linked.temporary_password_set is True
    assert linked.must_change_password is True


@pytest.mark.django_db
def test_guardian_with_own_password_in_other_centre_is_not_reset(tenant, other_tenant):
    user = User.objects.create_user(phone="998907770013", password="MyOwnPassword1")
    user.last_login = timezone.now()
    user.save()
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.PARENT)
    guardian = Guardian.objects.create(tenant=tenant, full_name="G", phone="998907770013")
    linked = provision_guardian_login(guardian, "TempPass12345")
    linked.refresh_from_db()
    assert linked.check_password("MyOwnPassword1")
    assert not linked.check_password("TempPass12345")
    assert linked.temporary_password_set is False


@pytest.mark.django_db
def test_owner_claim_does_not_overwrite_existing_account(other_tenant):
    user = User.objects.create_user(phone="998907770014", password="MyOwnPassword1")
    user.last_login = timezone.now()
    user.save()
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.TEACHER)
    tenant, _owner, _pw = provision_center(name="Delta", owner_phone="998907770014", owner_password="OwnerPass123")
    user.refresh_from_db()
    assert user.check_password("MyOwnPassword1")
    assert user.must_change_password is False
    assert Membership.objects.filter(tenant=tenant, user=user, role="owner").exists()


# --- 16: least privilege --------------------------------------------------------------------


@pytest.mark.django_db
def test_accountant_cannot_read_teaching_materials(tenant):
    accountant = member(tenant, Membership.Role.ACCOUNTANT, "998907770020")
    assert client_for(accountant, tenant).get("/api/v1/materials").status_code == 403


@pytest.mark.django_db
def test_admin_and_teacher_can_still_read_materials(tenant):
    admin = member(tenant, Membership.Role.ADMIN, "998907770021")
    teacher = member(tenant, Membership.Role.TEACHER, "998907770022")
    assert client_for(admin, tenant).get("/api/v1/materials").status_code == 200
    assert client_for(teacher, tenant).get("/api/v1/materials").status_code == 200


@pytest.mark.django_db
def test_teacher_invoice_output_hides_amounts_but_keeps_debt(tenant):
    from academics.models import Course, Enrollment, Group

    teacher_user = member(tenant, Membership.Role.TEACHER, "998907770023")
    teacher = Membership.objects.get(tenant=tenant, user=teacher_user)
    student = Student.objects.create(tenant=tenant, full_name="Pupil", phone="998907770024")
    course = Course.objects.create(tenant=tenant, name="C")
    group = Group.objects.create(tenant=tenant, name="G", course=course, teacher=teacher)
    Enrollment.objects.create(tenant=tenant, student=student, group=group, status="active", joined_at=timezone.localdate())
    invoice = Invoice.objects.create(
        tenant=tenant,
        number="T-1",
        student=student,
        amount="500000.00",
        due_at=timezone.now(),
        description="private note",
    )
    client = client_for(teacher_user, tenant)
    row = client.get("/api/v1/invoices").json()
    row = (row["results"] if isinstance(row, dict) else row)[0]
    for hidden in ("amount", "paid_amount", "description", "number", "subscription"):
        assert hidden not in row
    assert "balance" in row and "status" in row
    detail = client.get(f"/api/v1/invoices/{invoice.id}").json()
    assert "amount" not in detail and "balance" in detail


@pytest.mark.django_db
def test_accountant_still_sees_full_invoice(tenant):
    accountant = member(tenant, Membership.Role.ACCOUNTANT, "998907770025")
    student = Student.objects.create(tenant=tenant, full_name="P2", phone="998907770026")
    Invoice.objects.create(
        tenant=tenant, number="A-1", student=student, amount="10.00", due_at=timezone.now()
    )
    rows = client_for(accountant, tenant).get("/api/v1/invoices").json()
    rows = rows["results"] if isinstance(rows, dict) else rows
    assert rows[0]["amount"] == "10.00"


# --- 8: AI limits for existing centres ------------------------------------------------------


@pytest.mark.django_db
def test_ai_limits_backfill_fills_only_null():
    module = importlib.import_module("tenants.migrations.0015_backfill_ai_limits")
    empty = Tenant.objects.create(name="E", slug="e")
    custom = Tenant.objects.create(name="C", slug="c")
    Tenant.objects.filter(pk=empty.pk).update(
        ai_monthly_token_limit=None, ai_monthly_request_limit=None
    )
    Tenant.objects.filter(pk=custom.pk).update(
        ai_monthly_token_limit=500, ai_monthly_request_limit=None
    )
    module.backfill_ai_limits(apps, None)
    empty.refresh_from_db()
    custom.refresh_from_db()
    assert (empty.ai_monthly_token_limit, empty.ai_monthly_request_limit) == (2_000_000, 3000)
    assert (custom.ai_monthly_token_limit, custom.ai_monthly_request_limit) == (500, 3000)


# --- 20: configurable admin path ------------------------------------------------------------


def test_admin_path_defaults_to_admin():
    assert reverse("admin:index") == "/admin/"


def test_admin_path_comes_from_settings():
    import edu.urls

    try:
        with override_settings(ADMIN_URL="x7k2-secret/"):
            importlib.reload(edu.urls)
            clear_url_caches()
            assert reverse("admin:index", urlconf=edu.urls) == "/x7k2-secret/"
    finally:
        importlib.reload(edu.urls)
        clear_url_caches()
