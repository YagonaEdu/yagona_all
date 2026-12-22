from datetime import date, timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from crm.models import LeadStage
from students.models import Student
from tenants.models import Membership
from users.models import User


@pytest.mark.django_db
def test_login_accepts_email_and_phone(owner):
    client = APIClient()
    for identifier in ["owner@example.com", "+998901112233"]:
        response = client.post(
            "/api/v1/auth/token",
            {"identifier": identifier, "password": "StrongPass123"},
            format="json",
        )
        assert response.status_code == status.HTTP_200_OK
        assert response.data["access"]
        assert response.data["refresh"]


@pytest.mark.django_db
def test_tenant_isolation_returns_404(api_client, other_tenant):
    foreign_student = Student.objects.create(
        tenant=other_tenant, full_name="Foreign Student", phone="998900000001"
    )
    response = api_client.get(f"/api/v1/students/{foreign_student.id}")
    assert response.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_user_without_membership_cannot_discover_tenant(tenant):
    stranger = User.objects.create_user(email="stranger@example.com", password="StrongPass123")
    client = APIClient()
    client.force_authenticate(stranger)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    response = client.get("/api/v1/students")
    assert response.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_lead_conversion_is_atomic_and_idempotent(api_client, tenant):
    new_stage = LeadStage.objects.create(tenant=tenant, name="New", position=1)
    LeadStage.objects.create(tenant=tenant, name="Won", position=2, is_won=True)
    created = api_client.post(
        "/api/v1/leads",
        {
            "full_name": "Alice Student",
            "phone": "+998901234567",
            "source": "telegram",
            "stage": str(new_stage.id),
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    lead_id = created.data["id"]
    converted = api_client.post(f"/api/v1/leads/{lead_id}/convert", {}, format="json")
    assert converted.status_code == status.HTTP_201_CREATED
    assert Student.objects.filter(tenant=tenant, phone="+998901234567").count() == 1
    repeated = api_client.post(f"/api/v1/leads/{lead_id}/convert", {}, format="json")
    assert repeated.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_schedule_conflict_returns_409(api_client, academic_setup, teacher_membership):
    _, group, room = academic_setup
    starts = timezone.now() + timedelta(days=1)
    payload = {
        "group": str(group.id),
        "teacher": str(teacher_membership.id),
        "room": str(room.id),
        "starts_at": starts.isoformat(),
        "ends_at": (starts + timedelta(hours=1)).isoformat(),
    }
    first = api_client.post("/api/v1/lessons", payload, format="json")
    assert first.status_code == status.HTTP_201_CREATED
    conflict = api_client.post(
        "/api/v1/lessons",
        {**payload, "starts_at": (starts + timedelta(minutes=30)).isoformat()},
        format="json",
    )
    assert conflict.status_code == status.HTTP_409_CONFLICT
    adjacent = api_client.post(
        "/api/v1/lessons",
        {
            **payload,
            "starts_at": (starts + timedelta(hours=1)).isoformat(),
            "ends_at": (starts + timedelta(hours=2)).isoformat(),
        },
        format="json",
    )
    assert adjacent.status_code == status.HTTP_201_CREATED


@pytest.mark.django_db
def test_complete_core_crm_workflow(api_client, tenant, teacher_membership):
    course = api_client.post(
        "/api/v1/courses", {"name": "Math", "description": "Core course"}, format="json"
    )
    assert course.status_code == status.HTTP_201_CREATED
    room = api_client.post("/api/v1/rooms", {"name": "A-101", "capacity": 15}, format="json")
    assert room.status_code == status.HTTP_201_CREATED
    group = api_client.post(
        "/api/v1/groups",
        {
            "course": course.data["id"],
            "name": "Math A",
            "teacher": str(teacher_membership.id),
            "capacity": 10,
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=90)).isoformat(),
            "status": "active",
        },
        format="json",
    )
    assert group.status_code == status.HTTP_201_CREATED

    new_stage = LeadStage.objects.create(tenant=tenant, name="New", position=1)
    LeadStage.objects.create(tenant=tenant, name="Won", position=2, is_won=True)
    lead = api_client.post(
        "/api/v1/leads",
        {
            "full_name": "Workflow Student",
            "phone": "+998907770011",
            "stage": str(new_stage.id),
        },
        format="json",
    )
    student = api_client.post(
        f"/api/v1/leads/{lead.data['id']}/convert",
        {"group_id": group.data["id"]},
        format="json",
    )
    assert student.status_code == status.HTTP_201_CREATED

    starts = timezone.now() + timedelta(days=1)
    lesson = api_client.post(
        "/api/v1/lessons",
        {
            "group": group.data["id"],
            "teacher": str(teacher_membership.id),
            "room": room.data["id"],
            "starts_at": starts.isoformat(),
            "ends_at": (starts + timedelta(hours=1)).isoformat(),
        },
        format="json",
    )
    assert lesson.status_code == status.HTTP_201_CREATED

    plan = api_client.post(
        "/api/v1/plans",
        {
            "name": "8 lessons",
            "billing_type": "lessons",
            "price": "800000.00",
            "lesson_limit": 8,
            "duration_days": 30,
        },
        format="json",
    )
    assert plan.status_code == status.HTTP_201_CREATED
    subscription = api_client.post(
        "/api/v1/subscriptions",
        {
            "student": student.data["id"],
            "plan": plan.data["id"],
            "starts_on": date.today().isoformat(),
            "total_lessons": 8,
        },
        format="json",
    )
    assert subscription.status_code == status.HTTP_201_CREATED
    attendance = api_client.put(
        f"/api/v1/lessons/{lesson.data['id']}/attendance",
        {"entries": [{"student": student.data["id"], "status": "present"}]},
        format="json",
    )
    assert attendance.status_code == status.HTTP_200_OK

    invoice = api_client.post(
        "/api/v1/invoices",
        {
            "student": student.data["id"],
            "subscription": subscription.data["id"],
            "amount": "800000.00",
            "due_at": (timezone.now() + timedelta(days=7)).isoformat(),
        },
        format="json",
    )
    assert invoice.status_code == status.HTTP_201_CREATED
    payment = api_client.post(
        "/api/v1/payments",
        {
            "invoice": invoice.data["id"],
            "amount": "800000.00",
            "method": "cash",
            "idempotency_key": "workflow-payment-1",
        },
        format="json",
    )
    assert payment.status_code == status.HTTP_201_CREATED

    contact = api_client.post(
        "/api/v1/notification-contacts",
        {"student": student.data["id"], "kind": "telegram", "address": "100200300"},
        format="json",
    )
    api_client.post(f"/api/v1/notification-contacts/{contact.data['id']}/verify", {}, format="json")
    queued = api_client.post(
        f"/api/v1/notification-contacts/{contact.data['id']}/send-test",
        {"body": "Payment received"},
        format="json",
    )
    assert queued.status_code == status.HTTP_201_CREATED
    assert queued.data["status"] == "pending"

    dashboard = api_client.get("/api/v1/dashboard/summary")
    assert dashboard.status_code == status.HTTP_200_OK
    assert dashboard.data["active_students"] == 1
    assert dashboard.data["leads"]["conversion_rate"] == 100.0
    assert dashboard.data["collected_this_month"] == "800000"


@pytest.mark.django_db
def test_staff_creates_teacher_membership(api_client):
    created = api_client.post(
        "/api/v1/staff",
        {
            "email": "new-teacher@example.com",
            "password": "StrongPass123",
            "first_name": "Ada",
            "role": "teacher",
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    assert created.data["role"] == "teacher"
    listed = api_client.get("/api/v1/staff")
    assert listed.status_code == status.HTTP_200_OK
    emails = [item["user"]["email"] for item in listed.data["results"]]
    assert "new-teacher@example.com" in emails


@pytest.mark.django_db
def test_student_password_creates_login(api_client, tenant):
    created = api_client.post(
        "/api/v1/students",
        {
            "full_name": "Test Student",
            "phone": "+998909990001",
            "email": "kid@example.com",
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    temp = created.data["temporary_password"]
    # Random, never derived from the public phone + centre name.
    assert len(temp) == 10 and "998909990001" not in temp and tenant.name not in temp
    assert "password" not in created.data

    missing = api_client.post(
        "/api/v1/students",
        {"full_name": "No Phone"},
        format="json",
    )
    assert missing.status_code == status.HTTP_400_BAD_REQUEST

    guest = APIClient()
    token = guest.post(
        "/api/v1/auth/token",
        {"identifier": "+998909990001", "password": temp},
        format="json",
    )
    assert token.status_code == status.HTTP_200_OK
    guest.credentials(
        HTTP_AUTHORIZATION=f"Bearer {token.data['access']}",
        HTTP_X_TENANT_ID=str(tenant.id),
    )
    mine = guest.get("/api/v1/students")
    assert mine.status_code == status.HTTP_200_OK
    names = [item["full_name"] for item in mine.data["results"]]
    assert names == ["Test Student"]
    # Students have no access to the staff directory at all.
    assert guest.get("/api/v1/staff").status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_platform_admin_creates_center(owner, tenant):
    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)
    created = client.post(
        "/api/v1/platform/tenants",
        {
            "name": "Yangi Markaz",
            "owner_email": "yangi.owner@example.com",
            "owner_password": "StrongPass123",
            "owner_first_name": "Dilshod",
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    assert created.data["name"] == "Yangi Markaz"
    assert created.data["owner"]["email"] == "yangi.owner@example.com"
    assert created.data["includes_crm"] is True
    assert created.data["includes_app"] is True
    assert created.data["plan"] == "business"
    assert "owner_password" not in created.data
    listed = client.get("/api/v1/platform/tenants")
    names = [item["name"] for item in listed.data["results"]]
    assert "Yangi Markaz" in names
    assert tenant.name in names

    from datetime import date
    from decimal import Decimal

    from billing.models import SubscriptionPlan
    from billing.services import create_subscription
    from students.models import Student

    owner.is_superuser = True
    owner.save(update_fields=["is_superuser"])
    student = Student.objects.create(
        tenant=tenant, full_name="Ali Valiev", phone="998901234567", status=Student.Status.ACTIVE
    )
    plan = SubscriptionPlan.objects.create(
        tenant=tenant,
        name="8 уроков",
        billing_type=SubscriptionPlan.BillingType.LESSONS,
        price=Decimal("500000"),
        lesson_limit=8,
        duration_days=30,
    )
    create_subscription(tenant=tenant, student=student, plan=plan, starts_on=date.today())
    roster = client.get("/api/v1/platform/students?page_size=100")
    assert roster.status_code == status.HTTP_200_OK
    names = [item["full_name"] for item in roster.data["results"]]
    assert "Ali Valiev" in names
    ali = next(item for item in roster.data["results"] if item["full_name"] == "Ali Valiev")
    assert ali["tenant_name"] == tenant.name
    assert ali["active_subscription_count"] == 1
    assert ali["subscriptions"][0]["plan_name"] == "8 уроков"
    assert ali["subscriptions"][0]["remaining_lessons"] == 8
    summary = client.get("/api/v1/platform/students/summary")
    assert summary.data["students"] >= 1
    assert summary.data["with_active_subscription"] >= 1

    stranger = APIClient()
    stranger.force_authenticate(owner)
    owner.is_superuser = False
    owner.save(update_fields=["is_superuser"])
    forbidden = stranger.get("/api/v1/platform/tenants")
    assert forbidden.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_platform_tenant_list_search_filters_and_forbidden(owner, tenant):
    from datetime import timedelta

    from django.utils import timezone
    from rest_framework.test import APIClient

    from tenants.models import Tenant

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    Tenant.objects.create(name="Alpha Center", slug="alpha-center", plan="start", is_active=True)
    Tenant.objects.create(
        name="Beta Suspended",
        slug="beta-suspended",
        plan="business",
        is_active=False,
    )
    today = timezone.localdate()
    Tenant.objects.create(
        name="Gamma Expired",
        slug="gamma-expired",
        plan="business",
        is_active=True,
        licensed_until=today - timedelta(days=1),
    )

    search = client.get("/api/v1/platform/tenants?search=Alpha")
    assert search.status_code == status.HTTP_200_OK
    names = [item["name"] for item in search.data["results"]]
    assert "Alpha Center" in names
    assert "Beta Suspended" not in names

    suspended = client.get("/api/v1/platform/tenants?license_status=suspended")
    assert suspended.status_code == status.HTTP_200_OK
    assert suspended.data["count"] >= 1
    assert all(item["license_status"] == "suspended" for item in suspended.data["results"])

    plan = client.get("/api/v1/platform/tenants?plan=start")
    assert plan.status_code == status.HTTP_200_OK
    assert all(item["plan"] == "start" for item in plan.data["results"])

    product = client.get("/api/v1/platform/tenants?product=full")
    assert product.status_code == status.HTTP_200_OK
    assert all(item["includes_crm"] and item["includes_app"] for item in product.data["results"])

    owner.is_superuser = False
    owner.save(update_fields=["is_superuser"])
    forbidden = client.get("/api/v1/platform/tenants?search=Alpha")
    assert forbidden.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_platform_tenant_summary_and_forbidden(owner, tenant):
    from datetime import timedelta

    from django.utils import timezone

    from tenants.models import PlatformPlan, Tenant

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    PlatformPlan.objects.get_or_create(
        code="trial",
        defaults={
            "name": "Trial",
            "is_trial": True,
            "includes_crm": True,
            "includes_app": True,
            "sort_order": 1,
        },
    )
    PlatformPlan.objects.create(
        code="enterprise",
        name="Enterprise Custom",
        is_trial=False,
        includes_crm=True,
        includes_app=True,
        sort_order=90,
    )
    today = timezone.localdate()
    Tenant.objects.create(
        name="Summary Active",
        slug="summary-active",
        plan="business",
        is_active=True,
        includes_crm=True,
        includes_app=True,
        licensed_until=today + timedelta(days=30),
    )
    Tenant.objects.create(
        name="Summary Trial",
        slug="summary-trial",
        plan="trial",
        is_active=True,
        includes_crm=True,
        includes_app=False,
        licensed_until=today + timedelta(days=7),
    )
    Tenant.objects.create(
        name="Summary Expired",
        slug="summary-expired",
        plan="start",
        is_active=True,
        includes_crm=False,
        includes_app=True,
        licensed_until=today - timedelta(days=1),
    )
    Tenant.objects.create(
        name="Summary Suspended",
        slug="summary-suspended",
        plan="business",
        is_active=False,
        includes_crm=True,
        includes_app=True,
    )
    Tenant.objects.create(
        name="Summary Enterprise",
        slug="summary-enterprise",
        plan="enterprise",
        is_active=True,
        includes_crm=True,
        includes_app=True,
        licensed_until=today + timedelta(days=90),
    )

    summary = client.get("/api/v1/platform/tenants/summary")
    assert summary.status_code == status.HTTP_200_OK
    data = summary.data
    assert data["centers"] == Tenant.objects.count()
    assert data["active"] >= 1
    assert data["trial"] >= 1
    assert data["expired"] >= 1
    assert data["suspended"] >= 1
    assert data["with_crm"] >= 1
    assert data["with_app"] >= 1
    assert data["full_pack"] >= 1
    assert data["by_plan"]["enterprise"] == 1
    assert "enterprise" in data["by_plan"]
    assert sum(data["by_plan"].values()) == data["centers"]
    assert data["active"] + data["trial"] + data["expired"] + data["suspended"] == data["centers"]

    owner.is_superuser = False
    owner.save(update_fields=["is_superuser"])
    forbidden = client.get("/api/v1/platform/tenants/summary")
    assert forbidden.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_platform_tenant_retrieve_update_license_dates_and_forbidden(owner, tenant):
    from datetime import timedelta

    from django.utils import timezone

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    today = timezone.localdate()
    tenant.licensed_from = today
    tenant.licensed_until = today + timedelta(days=30)
    tenant.save(update_fields=["licensed_from", "licensed_until"])

    detail = client.get(f"/api/v1/platform/tenants/{tenant.id}")
    assert detail.status_code == status.HTTP_200_OK
    assert detail.data["id"] == str(tenant.id)
    assert detail.data["name"] == tenant.name
    assert "owner_password" not in detail.data
    assert "student_count" in detail.data
    assert "staff_count" in detail.data
    assert "license_status" in detail.data
    assert "is_active" in detail.data

    invalid = client.patch(
        f"/api/v1/platform/tenants/{tenant.id}",
        {
            "licensed_from": str(today),
            "licensed_until": str(today - timedelta(days=1)),
        },
        format="json",
    )
    assert invalid.status_code == status.HTTP_400_BAD_REQUEST
    assert "licensed_until" in (invalid.data.get("details") or invalid.data)

    extended = client.patch(
        f"/api/v1/platform/tenants/{tenant.id}",
        {"licensed_until": str(today + timedelta(days=60))},
        format="json",
    )
    assert extended.status_code == status.HTTP_200_OK
    assert extended.data["licensed_until"] == str(today + timedelta(days=60))
    assert "owner_password" not in extended.data

    owner.is_superuser = False
    owner.save(update_fields=["is_superuser"])
    forbidden_get = client.get(f"/api/v1/platform/tenants/{tenant.id}")
    assert forbidden_get.status_code == status.HTTP_403_FORBIDDEN
    forbidden_patch = client.patch(
        f"/api/v1/platform/tenants/{tenant.id}",
        {"is_active": False},
        format="json",
    )
    assert forbidden_patch.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_platform_plan_create_update_soft_deactivate_and_forbidden(owner):
    from decimal import Decimal

    from tenants.models import PlatformPlan

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    created = client.post(
        "/api/v1/platform/plans",
        {
            "code": "premium-qa",
            "name": "Premium QA",
            "description": "Test plan",
            "default_monthly_price": "900000.00",
            "default_billing_cycle": "monthly",
            "duration_days": 30,
            "is_trial": False,
            "includes_crm": True,
            "includes_app": True,
            "is_active": True,
            "sort_order": 50,
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    plan_id = created.data["id"]
    assert created.data["code"] == "premium-qa"
    assert created.data["is_active"] is True

    updated = client.patch(
        f"/api/v1/platform/plans/{plan_id}",
        {"name": "Premium QA Updated", "default_monthly_price": "950000.00"},
        format="json",
    )
    assert updated.status_code == status.HTTP_200_OK
    assert updated.data["name"] == "Premium QA Updated"
    assert Decimal(updated.data["default_monthly_price"]) == Decimal("950000.00")

    deleted = client.delete(f"/api/v1/platform/plans/{plan_id}")
    assert deleted.status_code == status.HTTP_204_NO_CONTENT
    plan = PlatformPlan.objects.get(pk=plan_id)
    assert plan.is_active is False
    assert PlatformPlan.objects.filter(pk=plan_id).exists()

    listed = client.get("/api/v1/platform/plans?page_size=100")
    assert listed.status_code == status.HTTP_200_OK
    soft = next(item for item in listed.data["results"] if item["id"] == plan_id)
    assert soft["is_active"] is False

    reactivated = client.patch(
        f"/api/v1/platform/plans/{plan_id}",
        {"is_active": True},
        format="json",
    )
    assert reactivated.status_code == status.HTTP_200_OK
    assert reactivated.data["is_active"] is True

    owner.is_superuser = False
    owner.save(update_fields=["is_superuser"])
    forbidden = client.get("/api/v1/platform/plans")
    assert forbidden.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_crm_feature_entitlement_enforced(
    api_client, tenant, owner, other_tenant, teacher_membership
):
    from tenants.models import Membership

    # Enabled: owner can list CRM leads
    tenant.includes_crm = True
    tenant.includes_app = False
    tenant.save(update_fields=["includes_crm", "includes_app"])
    enabled = api_client.get("/api/v1/leads")
    assert enabled.status_code == status.HTTP_200_OK

    # Staff students still work when app product is off (not a student-app boundary)
    students = api_client.get("/api/v1/students")
    assert students.status_code == status.HTTP_200_OK

    # Disabled CRM: direct HTTP is denied with stable feature code
    tenant.includes_crm = False
    tenant.save(update_fields=["includes_crm"])
    denied = api_client.get("/api/v1/leads")
    assert denied.status_code == status.HTTP_403_FORBIDDEN
    assert denied.data["code"] == "feature_not_enabled"
    assert denied.data.get("details", {}).get("feature") == "crm"
    assert "not enabled" in denied.data["message"].lower()

    stages = api_client.get("/api/v1/lead-stages")
    assert stages.status_code == status.HTTP_403_FORBIDDEN
    assert stages.data["code"] == "feature_not_enabled"

    tags = api_client.get("/api/v1/tags")
    assert tags.status_code == status.HTTP_403_FORBIDDEN
    assert tags.data["code"] == "feature_not_enabled"

    # Role permissions still apply when CRM is enabled
    tenant.includes_crm = True
    tenant.save(update_fields=["includes_crm"])
    teacher_client = APIClient()
    teacher_client.force_authenticate(teacher_membership.user)
    teacher_client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    teacher_denied = teacher_client.get("/api/v1/leads")
    assert teacher_denied.status_code == status.HTTP_403_FORBIDDEN
    assert teacher_denied.data["code"] != "feature_not_enabled"

    # Tenant B entitlement does not follow Tenant A
    other_tenant.includes_crm = True
    other_tenant.save(update_fields=["includes_crm"])
    Membership.objects.create(tenant=other_tenant, user=owner, role=Membership.Role.OWNER)
    tenant.includes_crm = False
    tenant.save(update_fields=["includes_crm"])

    a_denied = api_client.get("/api/v1/leads")
    assert a_denied.status_code == status.HTTP_403_FORBIDDEN
    assert a_denied.data["code"] == "feature_not_enabled"

    b_client = APIClient()
    b_client.force_authenticate(owner)
    b_client.credentials(HTTP_X_TENANT_ID=str(other_tenant.id))
    b_ok = b_client.get("/api/v1/leads")
    assert b_ok.status_code == status.HTTP_200_OK

    # Auth and platform remain available
    login = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "owner@example.com", "password": "StrongPass123"},
        format="json",
    )
    assert login.status_code == status.HTTP_200_OK
    refresh = APIClient().post(
        "/api/v1/auth/refresh",
        {"refresh": login.data["refresh"]},
        format="json",
    )
    assert refresh.status_code == status.HTTP_200_OK

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    platform = APIClient()
    platform.force_authenticate(owner)
    platform_list = platform.get("/api/v1/platform/tenants")
    assert platform_list.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_tenant_access_readable_by_education_roles_and_isolated(owner, tenant, other_tenant):
    def access_client(user, tenant_id):
        c = APIClient()
        c.force_authenticate(user)
        c.credentials(HTTP_X_TENANT_ID=str(tenant_id))
        return c

    for role, email in (
        (Membership.Role.OWNER, "owner@example.com"),
        (Membership.Role.ADMIN, "admin-access@example.com"),
        (Membership.Role.TEACHER, "teacher-access@example.com"),
        (Membership.Role.ACCOUNTANT, "accountant-access@example.com"),
    ):
        if role == Membership.Role.OWNER:
            user = owner
        else:
            user = User.objects.create_user(email=email, password="StrongPass123")
            Membership.objects.create(user=user, tenant=tenant, role=role)
        resp = access_client(user, tenant.id).get("/api/v1/tenant/access")
        assert resp.status_code == status.HTTP_200_OK, role
        body = resp.json()
        assert set(body.keys()) == {"features", "plan", "subscription"}
        assert set(body["features"].keys()) == {"crm", "app"}
        assert "legal" not in body
        assert "integrations" not in body
        assert "documents" not in body
        assert "owner" not in body
        assert body["plan"]["code"]
        assert "license_status" in body["subscription"]
        assert "licensed_until" in body["subscription"]
        assert isinstance(body["features"]["crm"], bool)
        assert isinstance(body["features"]["app"], bool)

    stranger = User.objects.create_user(
        email="stranger-access@example.com", password="StrongPass123"
    )
    denied = access_client(stranger, tenant.id).get("/api/v1/tenant/access")
    assert denied.status_code == status.HTTP_404_NOT_FOUND

    # Cross-tenant: member of A must not read B via X-Tenant-ID
    cross = access_client(owner, other_tenant.id).get("/api/v1/tenant/access")
    assert cross.status_code == status.HTTP_404_NOT_FOUND

    # Tenant switch: create membership on other and confirm payload follows X-Tenant-ID
    Membership.objects.create(user=owner, tenant=other_tenant, role=Membership.Role.OWNER)
    other_tenant.includes_crm = False
    other_tenant.save(update_fields=["includes_crm"])
    tenant.includes_crm = True
    tenant.save(update_fields=["includes_crm"])

    a_payload = access_client(owner, tenant.id).get("/api/v1/tenant/access").json()
    b_payload = access_client(owner, other_tenant.id).get("/api/v1/tenant/access").json()
    assert a_payload["features"]["crm"] is True
    assert b_payload["features"]["crm"] is False


@pytest.mark.django_db
def test_tenant_settings_write_still_restricted(tenant):
    teacher = User.objects.create_user(
        email="teacher-settings-write@example.com", password="StrongPass123"
    )
    Membership.objects.create(user=teacher, tenant=tenant, role=Membership.Role.TEACHER)
    client = APIClient()
    client.force_authenticate(teacher)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    resp = client.patch("/api/v1/tenant/settings", {"name": "Hacked"}, format="json")
    assert resp.status_code == status.HTTP_403_FORBIDDEN

    accountant = User.objects.create_user(
        email="acct-settings-write@example.com", password="StrongPass123"
    )
    Membership.objects.create(user=accountant, tenant=tenant, role=Membership.Role.ACCOUNTANT)
    client.force_authenticate(accountant)
    resp2 = client.patch("/api/v1/tenant/settings", {"name": "Hacked"}, format="json")
    assert resp2.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_tenant_license_enforcement_boundaries_and_safe_endpoints(
    api_client, tenant, owner, other_tenant
):
    from zoneinfo import ZoneInfo

    from django.utils import timezone

    from tenants.models import PlatformPlan

    tz = ZoneInfo("Asia/Tashkent")
    with timezone.override(tz):
        today = timezone.localdate()

        # Active business access
        tenant.is_active = True
        tenant.plan = "business"
        tenant.licensed_from = today - timedelta(days=10)
        tenant.licensed_until = today + timedelta(days=30)
        tenant.includes_crm = True
        tenant.save(
            update_fields=[
                "is_active",
                "plan",
                "licensed_from",
                "licensed_until",
                "includes_crm",
            ]
        )
        assert api_client.get("/api/v1/students").status_code == status.HTTP_200_OK

        # Trial remains accessible (existing semantics)
        PlatformPlan.objects.get_or_create(
            code="trial",
            defaults={
                "name": "Trial",
                "is_trial": True,
                "includes_crm": True,
                "includes_app": True,
            },
        )
        tenant.plan = "trial"
        tenant.save(update_fields=["plan"])
        assert api_client.get("/api/v1/students").status_code == status.HTTP_200_OK
        assert (
            api_client.get("/api/v1/tenant/access").json()["subscription"]["license_status"]
            == "trial"
        )

        # Last valid local day remains accessible
        tenant.plan = "business"
        tenant.licensed_until = today
        tenant.save(update_fields=["plan", "licensed_until"])
        last_day = api_client.get("/api/v1/students")
        assert last_day.status_code == status.HTTP_200_OK
        assert (
            api_client.get("/api/v1/tenant/access").json()["subscription"]["license_status"]
            == "active"
        )

        # First expired local day denied
        tenant.licensed_until = today - timedelta(days=1)
        tenant.save(update_fields=["licensed_until"])
        expired = api_client.get("/api/v1/students")
        assert expired.status_code == status.HTTP_403_FORBIDDEN
        assert expired.data["code"] == "license_expired"
        assert expired.data["details"]["license_status"] == "expired"
        assert expired.data["details"]["licensed_until"] == str(today - timedelta(days=1))

        # License wins over feature_not_enabled
        tenant.includes_crm = False
        tenant.save(update_fields=["includes_crm"])
        crm_expired = api_client.get("/api/v1/leads")
        assert crm_expired.status_code == status.HTTP_403_FORBIDDEN
        assert crm_expired.data["code"] == "license_expired"

        # Safe endpoints remain usable while restricted
        access = api_client.get("/api/v1/tenant/access")
        assert access.status_code == status.HTTP_200_OK
        assert access.json()["subscription"]["license_status"] == "expired"
        me = api_client.get("/api/v1/me")
        assert me.status_code == status.HTTP_200_OK
        tenants_list = api_client.get("/api/v1/me/tenants")
        assert tenants_list.status_code == status.HTTP_200_OK

        # Business write blocked
        write = api_client.patch("/api/v1/tenant/settings", {"name": "Blocked"}, format="json")
        assert write.status_code == status.HTTP_403_FORBIDDEN
        assert write.data["code"] == "license_expired"

        # Auth still works
        login = APIClient().post(
            "/api/v1/auth/token",
            {"identifier": "owner@example.com", "password": "StrongPass123"},
            format="json",
        )
        assert login.status_code == status.HTTP_200_OK
        refresh = APIClient().post(
            "/api/v1/auth/refresh",
            {"refresh": login.data["refresh"]},
            format="json",
        )
        assert refresh.status_code == status.HTTP_200_OK

        # Suspended denied (and inactive+expired → suspended precedence)
        tenant.is_active = False
        tenant.licensed_until = today - timedelta(days=5)
        tenant.save(update_fields=["is_active", "licensed_until"])
        suspended = api_client.get("/api/v1/students")
        assert suspended.status_code == status.HTTP_403_FORBIDDEN
        assert suspended.data["code"] == "tenant_suspended"
        assert suspended.data["details"]["license_status"] == "suspended"
        assert "licensed_until" not in (suspended.data.get("details") or {})
        access_susp = api_client.get("/api/v1/tenant/access")
        assert access_susp.status_code == status.HTTP_200_OK
        assert access_susp.json()["subscription"]["license_status"] == "suspended"

        # Non-member cannot discover license state of another tenant
        stranger = User.objects.create_user(
            email="license-stranger@example.com", password="StrongPass123"
        )
        stranger_client = APIClient()
        stranger_client.force_authenticate(stranger)
        stranger_client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
        hidden = stranger_client.get("/api/v1/students")
        assert hidden.status_code == status.HTTP_404_NOT_FOUND
        assert hidden.data.get("code") != "tenant_suspended"
        assert hidden.data.get("code") != "license_expired"

        # Null licensed_until never expires (existing rule)
        tenant.is_active = True
        tenant.licensed_until = None
        tenant.includes_crm = True
        tenant.save(update_fields=["is_active", "licensed_until", "includes_crm"])
        assert api_client.get("/api/v1/students").status_code == status.HTTP_200_OK

        # Future licensed_from does not block (existing rule)
        tenant.licensed_from = today + timedelta(days=7)
        tenant.licensed_until = today + timedelta(days=37)
        tenant.save(update_fields=["licensed_from", "licensed_until"])
        assert api_client.get("/api/v1/students").status_code == status.HTTP_200_OK

        # Active CRM entitlement unchanged
        assert api_client.get("/api/v1/leads").status_code == status.HTTP_200_OK
        tenant.includes_crm = False
        tenant.save(update_fields=["includes_crm"])
        feat = api_client.get("/api/v1/leads")
        assert feat.status_code == status.HTTP_403_FORBIDDEN
        assert feat.data["code"] == "feature_not_enabled"

        # Platform can manage and restore restricted tenants
        tenant.is_active = False
        tenant.licensed_until = today - timedelta(days=1)
        tenant.includes_crm = True
        tenant.save(update_fields=["is_active", "licensed_until", "includes_crm"])
        assert api_client.get("/api/v1/students").data["code"] == "tenant_suspended"

        owner.is_superuser = True
        owner.is_staff = True
        owner.save(update_fields=["is_superuser", "is_staff"])
        platform = APIClient()
        platform.force_authenticate(owner)
        listed = platform.get("/api/v1/platform/tenants")
        assert listed.status_code == status.HTTP_200_OK
        restored = platform.patch(
            f"/api/v1/platform/tenants/{tenant.id}",
            {
                "is_active": True,
                "licensed_until": str(today + timedelta(days=60)),
            },
            format="json",
        )
        assert restored.status_code == status.HTTP_200_OK
        tenant.refresh_from_db()
        assert tenant.is_active is True
        assert api_client.get("/api/v1/students").status_code == status.HTTP_200_OK
        owner.is_superuser = False
        owner.is_staff = False
        owner.save(update_fields=["is_superuser", "is_staff"])


@pytest.mark.django_db
def test_platform_students_registry_pagination_search_filters_and_permissions(
    owner, tenant, other_tenant, api_client
):
    from datetime import date, timedelta
    from decimal import Decimal

    from billing.models import StudentSubscription, SubscriptionPlan
    from billing.services import create_subscription
    from students.models import Student

    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    plan_a = SubscriptionPlan.objects.create(
        tenant=tenant,
        name="Plan A",
        billing_type=SubscriptionPlan.BillingType.LESSONS,
        price=Decimal("100000"),
        lesson_limit=4,
        duration_days=30,
    )
    plan_b = SubscriptionPlan.objects.create(
        tenant=other_tenant,
        name="Plan B",
        billing_type=SubscriptionPlan.BillingType.LESSONS,
        price=Decimal("100000"),
        lesson_limit=4,
        duration_days=30,
    )

    s1 = Student.objects.create(
        tenant=tenant,
        full_name="Alpha Student",
        phone="998901111001",
        email="alpha@example.com",
        status=Student.Status.ACTIVE,
    )
    s2 = Student.objects.create(
        tenant=tenant,
        full_name="Beta Archived",
        phone="998901111002",
        email="beta@example.com",
        status=Student.Status.ARCHIVED,
    )
    s3 = Student.objects.create(
        tenant=other_tenant,
        full_name="Gamma Other",
        phone="998901111003",
        email="gamma@example.com",
        status=Student.Status.ACTIVE,
    )
    Student.objects.create(
        tenant=tenant,
        full_name="Delta None",
        phone="998901111004",
        email="delta@example.com",
        status=Student.Status.INACTIVE,
    )
    create_subscription(tenant=tenant, student=s1, plan=plan_a, starts_on=date.today())
    expired = create_subscription(
        tenant=tenant, student=s2, plan=plan_a, starts_on=date.today() - timedelta(days=60)
    )
    StudentSubscription.objects.filter(id=expired.id).update(
        status=StudentSubscription.Status.EXPIRED,
        ends_on=date.today() - timedelta(days=1),
    )
    create_subscription(tenant=other_tenant, student=s3, plan=plan_b, starts_on=date.today())

    listed = client.get("/api/v1/platform/students?page_size=2&page=1")
    assert listed.status_code == status.HTTP_200_OK
    assert "results" in listed.data
    assert listed.data["count"] >= 4
    assert len(listed.data["results"]) == 2
    page1_ids = [row["id"] for row in listed.data["results"]]
    page2 = client.get("/api/v1/platform/students?page_size=2&page=2")
    assert page2.status_code == status.HTTP_200_OK
    page2_ids = [row["id"] for row in page2.data["results"]]
    assert set(page1_ids).isdisjoint(set(page2_ids))

    # Deterministic ordering: same page twice
    again = client.get("/api/v1/platform/students?page_size=2&page=1")
    assert [row["id"] for row in again.data["results"]] == page1_ids

    by_name = client.get("/api/v1/platform/students?search=Alpha")
    assert by_name.status_code == status.HTTP_200_OK
    assert any(row["full_name"] == "Alpha Student" for row in by_name.data["results"])
    by_phone = client.get("/api/v1/platform/students?search=998901111003")
    assert any(row["full_name"] == "Gamma Other" for row in by_phone.data["results"])
    by_email = client.get("/api/v1/platform/students?search=beta@example.com")
    assert any(row["full_name"] == "Beta Archived" for row in by_email.data["results"])
    by_center = client.get(f"/api/v1/platform/students?search={tenant.name}")
    names = {row["full_name"] for row in by_center.data["results"]}
    assert "Alpha Student" in names
    assert "Gamma Other" not in names

    filtered = client.get(f"/api/v1/platform/students?tenant={tenant.id}&status=active")
    assert filtered.status_code == status.HTTP_200_OK
    assert all(str(row["tenant_id"]) == str(tenant.id) for row in filtered.data["results"])
    assert all(row["status"] == "active" for row in filtered.data["results"])
    assert any(row["full_name"] == "Alpha Student" for row in filtered.data["results"])
    assert all(row["full_name"] != "Beta Archived" for row in filtered.data["results"])
    assert all(row["full_name"] != "Gamma Other" for row in filtered.data["results"])

    active_sub = client.get("/api/v1/platform/students?has_active_subscription=true")
    assert all(row["active_subscription_count"] > 0 for row in active_sub.data["results"])
    expired_sub = client.get("/api/v1/platform/students?has_expired_subscription=true")
    assert any(row["full_name"] == "Beta Archived" for row in expired_sub.data["results"])
    none_sub = client.get("/api/v1/platform/students?has_subscription=false")
    assert any(row["full_name"] == "Delta None" for row in none_sub.data["results"])
    assert all(row["subscription_count"] == 0 for row in none_sub.data["results"])

    combined = client.get(
        f"/api/v1/platform/students?page=1&page_size=25&tenant={tenant.id}"
        f"&status=active&search=Alpha&has_active_subscription=true"
    )
    assert combined.status_code == status.HTTP_200_OK
    assert combined.data["count"] == 1
    assert combined.data["results"][0]["full_name"] == "Alpha Student"

    summary = client.get("/api/v1/platform/students/summary")
    assert summary.status_code == status.HTTP_200_OK
    global_count = Student.objects.count()
    assert summary.data["students"] == global_count
    page_tiny = client.get("/api/v1/platform/students?page_size=1")
    assert page_tiny.data["count"] == global_count
    assert len(page_tiny.data["results"]) == 1

    sample = listed.data["results"][0]
    for secret in ("password", "password_hash", "temporary_password", "token", "notes"):
        assert secret not in sample

    assert client.post("/api/v1/platform/students", {}, format="json").status_code in (
        status.HTTP_405_METHOD_NOT_ALLOWED,
        status.HTTP_403_FORBIDDEN,
    )
    assert client.patch(f"/api/v1/platform/students/{s1.id}", {}, format="json").status_code in (
        status.HTTP_405_METHOD_NOT_ALLOWED,
        status.HTTP_404_NOT_FOUND,
    )

    # Non-admin cannot use platform registry even with foreign tenant id
    owner.is_superuser = False
    owner.is_staff = False
    owner.save(update_fields=["is_superuser", "is_staff"])
    denied = client.get(f"/api/v1/platform/students?tenant={other_tenant.id}")
    assert denied.status_code == status.HTTP_403_FORBIDDEN
    denied_summary = client.get("/api/v1/platform/students/summary")
    assert denied_summary.status_code == status.HTTP_403_FORBIDDEN

    # Tenant-scoped isolation still holds
    foreign = Student.objects.create(
        tenant=other_tenant, full_name="Foreign Hidden", phone="998909999001"
    )
    api_client.force_authenticate(owner)
    api_client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    isolated = api_client.get(f"/api/v1/students/{foreign.id}")
    assert isolated.status_code == status.HTTP_404_NOT_FOUND


@pytest.mark.django_db
def test_me_profile_and_password_change_revokes_all_sessions(owner, tenant):
    from users.models import User

    other = User.objects.create_user(
        email="other.session@example.com", password="OtherStrongPass123"
    )
    Membership.objects.create(user=other, tenant=tenant, role=Membership.Role.OWNER)

    client = APIClient()
    client.force_authenticate(owner)

    me = client.get("/api/v1/me")
    assert me.status_code == status.HTTP_200_OK
    assert "password" not in me.data

    anonymous = APIClient().get("/api/v1/me")
    assert anonymous.status_code == status.HTTP_401_UNAUTHORIZED

    patched = client.patch(
        "/api/v1/me",
        {
            "first_name": "Updated",
            "last_name": "Owner",
            "is_superuser": True,
            "password": "ShouldIgnore123",
        },
        format="json",
    )
    assert patched.status_code == status.HTTP_200_OK
    owner.refresh_from_db()
    assert owner.first_name == "Updated"
    assert owner.check_password("StrongPass123")
    assert owner.is_superuser is False

    # Two active sessions before password change
    login_a = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "owner@example.com", "password": "StrongPass123"},
        format="json",
    )
    login_b = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "owner@example.com", "password": "StrongPass123"},
        format="json",
    )
    assert login_a.status_code == status.HTTP_200_OK
    assert login_b.status_code == status.HTTP_200_OK
    access_a, refresh_a = login_a.data["access"], login_a.data["refresh"]
    access_b, refresh_b = login_b.data["access"], login_b.data["refresh"]

    other_login = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "other.session@example.com", "password": "OtherStrongPass123"},
        format="json",
    )
    assert other_login.status_code == status.HTTP_200_OK
    other_access, other_refresh = other_login.data["access"], other_login.data["refresh"]

    session_client = APIClient()
    session_client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_a}")
    changed = session_client.post(
        "/api/v1/me/password",
        {"current_password": "StrongPass123", "new_password": "AnotherStrongPass123"},
        format="json",
    )
    assert changed.status_code == status.HTTP_200_OK
    assert "password" not in changed.data
    assert "access" not in changed.data
    assert "refresh" not in changed.data

    owner.refresh_from_db()
    assert owner.check_password("AnotherStrongPass123")
    assert not owner.check_password("StrongPass123")
    assert owner.password != "AnotherStrongPass123"
    assert "$" in owner.password

    # Pre-change access tokens rejected
    for token in (access_a, access_b):
        denied = APIClient()
        denied.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        resp = denied.get("/api/v1/me")
        assert resp.status_code in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)

    # Pre-change refresh tokens rejected
    for token in (refresh_a, refresh_b):
        refresh_resp = APIClient().post(
            "/api/v1/auth/refresh",
            {"refresh": token},
            format="json",
        )
        assert refresh_resp.status_code in (
            status.HTTP_401_UNAUTHORIZED,
            status.HTTP_403_FORBIDDEN,
        )

    # Another user's tokens remain valid
    other_client = APIClient()
    other_client.credentials(HTTP_AUTHORIZATION=f"Bearer {other_access}")
    assert other_client.get("/api/v1/me").status_code == status.HTTP_200_OK
    other_refresh_ok = APIClient().post(
        "/api/v1/auth/refresh",
        {"refresh": other_refresh},
        format="json",
    )
    assert other_refresh_ok.status_code == status.HTTP_200_OK
    assert other_refresh_ok.data.get("access")

    old_login = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "owner@example.com", "password": "StrongPass123"},
        format="json",
    )
    assert old_login.status_code in (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN)
    new_login = APIClient().post(
        "/api/v1/auth/token",
        {"identifier": "owner@example.com", "password": "AnotherStrongPass123"},
        format="json",
    )
    assert new_login.status_code == status.HTTP_200_OK
    new_client = APIClient()
    new_client.credentials(HTTP_AUTHORIZATION=f"Bearer {new_login.data['access']}")
    assert new_client.get("/api/v1/me").status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_platform_center_create_password_never_echoed(owner, tenant):
    owner.is_superuser = True
    owner.is_staff = True
    owner.save(update_fields=["is_superuser", "is_staff"])
    client = APIClient()
    client.force_authenticate(owner)

    created = client.post(
        "/api/v1/platform/tenants",
        {
            "name": "Credential Center",
            "owner_email": "cred.owner@example.com",
            "owner_password": "CenterOwnerPass123",
            "owner_first_name": "Cred",
        },
        format="json",
    )
    assert created.status_code == status.HTTP_201_CREATED
    assert "owner_password" not in created.data
    center_id = created.data["id"]

    from users.models import User

    cred_user = User.objects.get(email="cred.owner@example.com")
    assert cred_user.check_password("CenterOwnerPass123")
    assert cred_user.password != "CenterOwnerPass123"
    assert "$" in cred_user.password

    listed = client.get("/api/v1/platform/tenants?search=Credential")
    assert listed.status_code == status.HTTP_200_OK
    for row in listed.data["results"]:
        assert "owner_password" not in row

    detail = client.get(f"/api/v1/platform/tenants/{center_id}")
    assert detail.status_code == status.HTTP_200_OK
    assert "owner_password" not in detail.data

    updated = client.patch(
        f"/api/v1/platform/tenants/{center_id}",
        {"city": "Tashkent", "owner_password": "UpdatedOwnerPass123"},
        format="json",
    )
    assert updated.status_code == status.HTTP_200_OK
    assert "owner_password" not in updated.data

    summary = client.get("/api/v1/platform/tenants/summary")
    assert summary.status_code == status.HTTP_200_OK
    assert "owner_password" not in summary.data

    cred_user.refresh_from_db()
    assert cred_user.check_password("UpdatedOwnerPass123")
    assert cred_user.password != "UpdatedOwnerPass123"
    assert cred_user.password != "CenterOwnerPass123"
    assert "$" in cred_user.password


def test_teacher_cannot_read_centre_dashboard_summary(teacher_membership, tenant):
    """Revenue, debts and the lead funnel are for owner / reception / accountant only."""
    client = APIClient()
    client.force_authenticate(teacher_membership.user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    assert client.get("/api/v1/dashboard/summary").status_code == status.HTTP_403_FORBIDDEN


def test_student_duplicate_phone_is_a_clear_400(api_client):
    first = api_client.post(
        "/api/v1/students", {"full_name": "First", "phone": "+998901234500"}, format="json"
    )
    assert first.status_code == status.HTTP_201_CREATED
    again = api_client.post(
        "/api/v1/students", {"full_name": "Second", "phone": "+998901234500"}, format="json"
    )
    assert again.status_code == status.HTTP_400_BAD_REQUEST
    assert "phone" in again.json()["details"]


def test_failed_student_login_leaves_no_card(api_client, teacher_membership, tenant):
    """The phone belongs to a staff account: the API refuses and must not keep the card."""
    from students.models import Student

    phone = teacher_membership.user.phone
    response = api_client.post(
        "/api/v1/students", {"full_name": "Staff Phone", "phone": phone}, format="json"
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert not Student.objects.filter(tenant=tenant, full_name="Staff Phone").exists()


def test_malformed_tenant_header_is_not_a_server_error(owner):
    client = APIClient()
    client.force_authenticate(owner)
    client.credentials(HTTP_X_TENANT_ID="not-a-uuid")
    response = client.get("/api/v1/students")
    assert response.status_code < 500
