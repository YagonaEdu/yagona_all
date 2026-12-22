from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from academics.models import Enrollment
from attendance.models import Attendance
from billing.models import Invoice
from homework.models import Homework, HomeworkSubmission
from scheduling.models import Lesson
from students.models import Guardian, Student, StudentGuardian
from tenants.models import Membership


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def family(tenant, academic_setup, teacher_membership):
    _, group, room = academic_setup
    child = Student.objects.create(tenant=tenant, full_name="Ali Valiyev", phone="998901000001")
    stranger = Student.objects.create(tenant=tenant, full_name="Other Kid", phone="998901000002")
    for student in (child, stranger):
        Enrollment.objects.create(
            tenant=tenant, student=student, group=group, joined_at=timezone.localdate()
        )
    guardian = Guardian.objects.create(tenant=tenant, full_name="Vali Valiyev", phone="998901234567")
    StudentGuardian.objects.create(
        tenant=tenant, student=child, guardian=guardian, relationship="Отец", is_primary=True
    )
    now = timezone.now()
    past = Lesson.objects.create(
        tenant=tenant,
        group=group,
        teacher=teacher_membership,
        room=room,
        starts_at=now - timedelta(days=1),
        ends_at=now - timedelta(days=1) + timedelta(hours=1),
        topic="Past simple",
    )
    Lesson.objects.create(
        tenant=tenant,
        group=group,
        teacher=teacher_membership,
        room=room,
        starts_at=now + timedelta(days=1),
        ends_at=now + timedelta(days=1, hours=1),
        topic="Future",
    )
    Attendance.objects.create(tenant=tenant, lesson=past, student=child, status="late")
    Attendance.objects.create(tenant=tenant, lesson=past, student=stranger, status="present")
    graded = Homework.objects.create(
        tenant=tenant, group=group, title="Essay", max_score=10, is_published=True,
        due_at=now - timedelta(days=2),
    )
    Homework.objects.create(
        tenant=tenant, group=group, title="Overdue task", is_published=True,
        due_at=now - timedelta(days=1),
    )
    Homework.objects.create(tenant=tenant, group=group, title="Draft (hidden)", is_published=False)
    HomeworkSubmission.objects.create(
        tenant=tenant, homework=graded, student=child, status="graded", score=8,
        feedback="Good", graded_at=now,
    )
    Invoice.objects.create(
        tenant=tenant, number="INV-1", student=child, amount="300000.00",
        paid_amount="100000.00", due_at=now + timedelta(days=3), status="partially_paid",
    )
    Invoice.objects.create(
        tenant=tenant, number="INV-2", student=stranger, amount="999.00", due_at=now,
    )
    return {"child": child, "stranger": stranger, "guardian": guardian}


@pytest.fixture
def parent(api_client, family):
    response = api_client.post(f"/api/v1/guardians/{family['guardian'].id}/access")
    assert response.status_code == status.HTTP_200_OK, response.data
    assert response.data["has_access"] is True
    assert len(response.data["temporary_password"]) == 10
    family["guardian"].refresh_from_db()
    return family["guardian"].user, response.data["temporary_password"]


@pytest.mark.django_db
def test_admin_gives_parent_access_and_parent_signs_in(parent, tenant):
    user, password = parent
    assert Membership.objects.get(tenant=tenant, user=user).role == Membership.Role.PARENT
    response = APIClient().post(
        "/api/v1/auth/token", {"identifier": "998901234567", "password": password}, format="json"
    )
    assert response.status_code == status.HTTP_200_OK, response.data


@pytest.mark.django_db
def test_parent_sees_only_own_child(parent, tenant, family):
    user, _ = parent
    client = client_for(user, tenant)
    children = client.get("/api/v1/parent/children").json()
    assert [row["full_name"] for row in children] == ["Ali Valiyev"]
    stats = children[0]["stats"]
    assert stats["attendance"]["rate"] == 100  # late still counts as came
    assert stats["average_percent"] == 80
    assert stats["homework_overdue"] == 1
    assert stats["debt"]["amount"] == "200000.00"

    stranger = family["stranger"].id
    for path in ("overview", "schedule", "progress", "homework", "payments"):
        assert client.get(f"/api/v1/parent/children/{stranger}/{path}").status_code == 404


def test_excused_absence_does_not_lower_attendance_rate(family):
    from students.parent_views import attendance_stats

    child = family["child"]
    lesson = Attendance.objects.get(student=child).lesson
    lesson.pk = None
    lesson.starts_at -= timedelta(days=1)
    lesson.ends_at -= timedelta(days=1)
    lesson.save()
    Attendance.objects.create(tenant=child.tenant, lesson=lesson, student=child, status="excused")
    stats = attendance_stats(child)
    assert (stats["total"], stats["excused"], stats["rate"]) == (2, 1, 100)


@pytest.mark.django_db
def test_parent_overview_and_sections(parent, tenant, family):
    user, _ = parent
    client = client_for(user, tenant)
    child = family["child"].id
    overview = client.get(f"/api/v1/parent/children/{child}/overview?lang=ru").json()
    assert overview["groups"][0]["name"] == "Beginner A"
    assert [lesson["topic"] for lesson in overview["next_lessons"]] == ["Future"]
    assert overview["recent_grades"][0]["feedback"] == "Good"
    assert overview["weekly_report"].startswith("Здравствуйте")

    homework = client.get(f"/api/v1/parent/children/{child}/homework").json()
    assert {row["title"]: row["state"] for row in homework} == {
        "Essay": "graded",
        "Overdue task": "overdue",
    }
    payments = client.get(f"/api/v1/parent/children/{child}/payments").json()
    assert [row["number"] for row in payments["invoices"]] == ["INV-1"]
    progress = client.get(f"/api/v1/parent/children/{child}/progress").json()
    assert [row["status"] for row in progress["attendance"]] == ["late"]
    profile = client.get("/api/v1/parent/profile").json()
    assert profile["full_name"] == "Vali Valiyev"
    assert profile["children"][0]["relationship"] == "Отец"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/students",
        "/api/v1/guardians",
        "/api/v1/attendance",
        "/api/v1/invoices",
        "/api/v1/payments",
        "/api/v1/lessons",
        "/api/v1/groups",
        "/api/v1/homeworks",
        "/api/v1/leads",
        "/api/v1/staff",
        "/api/v1/ai/status",
    ],
)
def test_parent_is_denied_every_staff_and_student_api(api_client, parent, tenant, path):
    assert api_client.get(path).status_code == 200  # the owner reads it: the route exists
    user, _ = parent
    response = client_for(user, tenant).get(path)
    assert response.status_code == 403, (path, response.status_code)


@pytest.mark.django_db
def test_other_roles_cannot_use_parent_api(api_client, family):
    assert api_client.get("/api/v1/parent/children").status_code == 403


@pytest.mark.django_db
def test_student_phone_is_not_reused_for_parent(api_client, tenant, family):
    from students.services import provision_student_login

    provision_student_login(family["child"], "StrongPass123")
    guardian = family["guardian"]
    guardian.phone = family["child"].phone
    guardian.save()
    response = api_client.post(f"/api/v1/guardians/{guardian.id}/access")
    assert response.status_code == 400
    assert "Ali Valiyev" in str(response.data)


@pytest.mark.django_db
def test_revoke_closes_cabinet_and_parent_is_not_staff(api_client, parent, tenant, family):
    user, _ = parent
    staff = api_client.get("/api/v1/staff?page_size=100").json()
    rows = staff.get("results", staff)
    assert all(str(row.get("user_id", "")) != str(user.id) for row in rows)
    assert api_client.delete(f"/api/v1/guardians/{family['guardian'].id}/access").status_code == 204
    assert not Membership.objects.filter(tenant=tenant, user=user).exists()
    assert client_for(user, tenant).get("/api/v1/parent/children").status_code == 404
