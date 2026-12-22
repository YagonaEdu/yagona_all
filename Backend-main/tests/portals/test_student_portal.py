from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from attendance.models import Attendance
from billing.models import Invoice, Payment
from scheduling.models import Lesson
from students.models import Student
from tenants.models import Membership
from users.models import User


@pytest.fixture
def portal(tenant, academic_setup, teacher_membership):
    _, group, room = academic_setup
    user = User.objects.create_user(phone="998907776655", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = Student.objects.create(tenant=tenant, full_name="Me", user=user)
    other = Student.objects.create(tenant=tenant, full_name="Other")
    starts = timezone.now() - timedelta(days=1)
    lesson = Lesson.objects.create(
        tenant=tenant,
        group=group,
        teacher=teacher_membership,
        room=room,
        starts_at=starts,
        ends_at=starts + timedelta(hours=1),
        topic="Present simple",
    )
    for student in (me, other):
        Attendance.objects.create(tenant=tenant, lesson=lesson, student=student, status="present")
        invoice = Invoice.objects.create(
            tenant=tenant,
            number=f"INV-{student.full_name}",
            student=student,
            amount="100.00",
            due_at=timezone.now(),
        )
        Payment.objects.create(
            tenant=tenant,
            invoice=invoice,
            amount="100.00",
            method="cash",
            idempotency_key=f"pay-{student.full_name}",
            paid_at=timezone.now(),
        )
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client, me


@pytest.mark.django_db
def test_student_sees_only_own_attendance_history(portal):
    client, me = portal
    response = client.get("/api/v1/attendance?page_size=100")
    assert response.status_code == status.HTTP_200_OK
    rows = response.data["results"]
    assert len(rows) == 1
    assert rows[0]["student"] == me.id
    assert rows[0]["lesson_topic"] == "Present simple"
    assert rows[0]["course_name"] == "English"
    assert rows[0]["group_name"] == "Beginner A"


@pytest.mark.django_db
def test_student_reads_only_own_payments(portal):
    client, me = portal
    response = client.get("/api/v1/payments?page_size=100&ordering=-paid_at")
    assert response.status_code == status.HTTP_200_OK
    assert len(response.data["results"]) == 1
    created = client.post("/api/v1/payments", {}, format="json")
    assert created.status_code == status.HTTP_403_FORBIDDEN


@pytest.fixture
def learning(tenant, academic_setup, teacher_membership):
    from datetime import date

    from academics.models import Enrollment, Group
    from assignments.models import TeachingMaterial

    course, group, _ = academic_setup
    foreign_group = Group.objects.create(
        tenant=tenant,
        course=course,
        name="Other group",
        teacher=teacher_membership,
        capacity=10,
        start_date=date.today(),
        end_date=date.today(),
        status=Group.Status.ACTIVE,
    )
    user = User.objects.create_user(phone="998907770001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = Student.objects.create(tenant=tenant, full_name="Me", user=user)
    Enrollment.objects.create(tenant=tenant, student=me, group=group, joined_at=date.today())

    materials = {}
    for title, status_, target in [
        ("Mine", "published", group),
        ("Draft material", "draft", group),
        ("Foreign material", "published", foreign_group),
    ]:
        materials[title] = TeachingMaterial.objects.create(
            tenant=tenant, teacher=teacher_membership, group=target, title=title, status=status_
        )

    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client, materials


@pytest.mark.django_db
def test_student_materials_scoped_to_own_published(learning):
    client, materials = learning
    response = client.get("/api/v1/materials?page_size=100")
    assert response.status_code == status.HTTP_200_OK
    assert [row["title"] for row in response.data["results"]] == ["Mine"]
    hidden = materials["Foreign material"]
    assert client.get(f"/api/v1/materials/{hidden.id}").status_code == 404
    assert client.post("/api/v1/materials", {"title": "x"}, format="json").status_code == 403


@pytest.mark.django_db
def test_other_tenant_cannot_reach_materials(learning, other_tenant):
    _, materials = learning
    user = User.objects.create_user(phone="998907770002", password="StrongPass123")
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.STUDENT)
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(other_tenant.id))
    assert client.get(f"/api/v1/materials/{materials['Mine'].id}").status_code == 404


@pytest.mark.django_db
def test_student_sees_only_own_guardians(tenant):
    from students.models import Guardian, StudentGuardian

    user = User.objects.create_user(phone="998907770003", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = Student.objects.create(tenant=tenant, full_name="Me", user=user)
    other = Student.objects.create(tenant=tenant, full_name="Other")
    mom = Guardian.objects.create(tenant=tenant, full_name="My mom", phone="+998900000001")
    stranger = Guardian.objects.create(tenant=tenant, full_name="Stranger", phone="+998900000002")
    StudentGuardian.objects.create(tenant=tenant, student=me, guardian=mom, relationship="mother")
    StudentGuardian.objects.create(
        tenant=tenant, student=other, guardian=stranger, relationship="father"
    )

    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    guardians = client.get("/api/v1/guardians").data["results"]
    links = client.get("/api/v1/student-guardians").data["results"]
    assert [row["full_name"] for row in guardians] == ["My mom"]
    assert [row["student"] for row in links] == [me.id]
    assert client.get(f"/api/v1/guardians/{stranger.id}").status_code == 404


@pytest.mark.django_db
def test_student_lessons_have_names_and_respect_date_range(
    tenant, academic_setup, teacher_membership
):
    from datetime import date

    from academics.models import Enrollment

    course, group, room = academic_setup
    teacher_membership.user.first_name = "Нодира"
    teacher_membership.user.save()
    user = User.objects.create_user(phone="998907770004", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = Student.objects.create(tenant=tenant, full_name="Me", user=user)
    Enrollment.objects.create(tenant=tenant, student=me, group=group, joined_at=date.today())
    now = timezone.now()
    for days in (-10, 1, 30):
        starts = now + timedelta(days=days)
        Lesson.objects.create(
            tenant=tenant,
            group=group,
            teacher=teacher_membership,
            room=room,
            starts_at=starts,
            ends_at=starts + timedelta(hours=1),
        )

    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    week = client.get(
        "/api/v1/lessons",
        {
            "starts_at_from": now.isoformat(),
            "starts_at_to": (now + timedelta(days=7)).isoformat(),
        },
    ).data["results"]
    assert len(week) == 1
    lesson = week[0]
    assert lesson["course_name"] == course.name
    assert lesson["group_name"] == group.name
    assert lesson["room_name"] == room.name
    assert lesson["teacher_name"] == "Нодира"
