from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from tenants.models import Membership
from users.models import User


def _student(tenant, name, phone, user=None):
    from students.models import Student

    return Student.objects.create(
        tenant=tenant, full_name=name, phone=phone, status=Student.Status.ACTIVE, user=user
    )


def _client(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def cabinet(tenant, academic_setup):
    from academics.models import Enrollment
    from attendance.models import Attendance
    from billing.models import Invoice, Payment
    from scheduling.models import Lesson
    from students.models import Guardian, StudentGuardian

    course, group, room = academic_setup
    user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = _student(tenant, "Me Student", "998901000001", user=user)
    other = _student(tenant, "Other Student", "998901000002")
    now = timezone.now()
    for student in (me, other):
        Enrollment.objects.create(
            tenant=tenant, student=student, group=group, status="active", joined_at=now.date()
        )

    lessons = [
        Lesson.objects.create(
            tenant=tenant,
            group=group,
            teacher=group.teacher,
            room=room,
            starts_at=now + timedelta(days=offset),
            ends_at=now + timedelta(days=offset, hours=1),
        )
        for offset in (-30, -1, 2)
    ]
    for student in (me, other):
        Attendance.objects.create(
            tenant=tenant, lesson=lessons[1], student=student, status="present"
        )

    my_guardian = Guardian.objects.create(tenant=tenant, full_name="My Mom", phone="998907000001")
    other_guardian = Guardian.objects.create(
        tenant=tenant, full_name="Other Dad", phone="998907000002"
    )
    StudentGuardian.objects.create(tenant=tenant, student=me, guardian=my_guardian)
    StudentGuardian.objects.create(tenant=tenant, student=other, guardian=other_guardian)

    invoices = {}
    for key, student in (("me", me), ("other", other)):
        invoice = Invoice.objects.create(
            tenant=tenant,
            number=f"INV-{key}",
            student=student,
            amount=Decimal("100000"),
            due_at=now + timedelta(days=5),
        )
        Payment.objects.create(
            tenant=tenant,
            invoice=invoice,
            amount=Decimal("50000"),
            method="cash",
            idempotency_key=f"pay-{key}",
            paid_at=now,
        )
        invoices[key] = invoice
    return {
        "client": _client(user, tenant),
        "me": me,
        "other": other,
        "lessons": lessons,
        "invoices": invoices,
    }


def _ids(response):
    data = response.data
    rows = data["results"] if isinstance(data, dict) and "results" in data else data
    return {str(row["id"]) for row in rows}


def test_student_sees_only_own_guardians_and_links(cabinet):
    client = cabinet["client"]
    guardians = client.get("/api/v1/guardians")
    assert guardians.status_code == status.HTTP_200_OK
    assert [row["full_name"] for row in guardians.data["results"]] == ["My Mom"]
    links = client.get("/api/v1/student-guardians")
    assert {row["student"] for row in links.data["results"]} == {cabinet["me"].id}


def test_student_lesson_attendance_shows_only_own_mark(cabinet):
    client = cabinet["client"]
    response = client.get(f"/api/v1/lessons/{cabinet['lessons'][1].id}/attendance")
    assert response.status_code == status.HTTP_200_OK
    assert [row["student"] for row in response.data] == [cabinet["me"].id]


def test_student_attendance_history_endpoint(cabinet):
    client = cabinet["client"]
    response = client.get("/api/v1/attendance")
    assert response.status_code == status.HTTP_200_OK
    rows = response.data["results"]
    assert len(rows) == 1
    assert rows[0]["student"] == cabinet["me"].id
    assert rows[0]["course_name"] == "English"
    assert rows[0]["group_name"] == "Beginner A"


def test_student_lessons_respect_date_range_and_names(cabinet):
    client = cabinet["client"]
    now = timezone.now()
    frm = (now - timedelta(days=7)).isoformat()
    to = (now + timedelta(days=7)).isoformat()
    response = client.get("/api/v1/lessons", {"starts_at_from": frm, "starts_at_to": to})
    assert response.status_code == status.HTTP_200_OK
    assert _ids(response) == {str(cabinet["lessons"][1].id), str(cabinet["lessons"][2].id)}
    row = response.data["results"][0]
    assert row["course_name"] == "English"
    assert row["group_name"] == "Beginner A"
    assert row["room_name"] == "Room 1"


def test_student_does_not_see_trial_lessons(cabinet, tenant):
    """A trial lesson in the student's group holds a guest's name and phone in its topic."""
    from scheduling.models import Lesson

    first = cabinet["lessons"][0]
    now = timezone.now()
    trial = Lesson.objects.create(
        tenant=tenant,
        group=first.group,
        teacher=first.group.teacher,
        room=first.room,
        starts_at=now + timedelta(days=1),
        ends_at=now + timedelta(days=1, hours=1),
        topic="ПРОБНЫЙ: Guest Person · +998901112233",
    )
    client = cabinet["client"]
    response = client.get("/api/v1/lessons")
    assert response.status_code == status.HTTP_200_OK
    assert str(trial.id) not in _ids(response)
    assert client.get(f"/api/v1/lessons/{trial.id}").status_code == status.HTTP_404_NOT_FOUND


def test_student_payments_and_credits_are_own_only(cabinet):
    client = cabinet["client"]
    payments = client.get("/api/v1/payments")
    assert payments.status_code == status.HTTP_200_OK
    assert {row["invoice"] for row in payments.data["results"]} == {cabinet["invoices"]["me"].id}
    created = client.post(
        "/api/v1/payments",
        {"invoice": str(cabinet["invoices"]["me"].id), "amount": "1000", "method": "cash"},
        format="json",
    )
    assert created.status_code == status.HTTP_403_FORBIDDEN


def test_student_without_card_sees_nothing(tenant, academic_setup):
    user = User.objects.create_user(phone="998901000099", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    _student(tenant, "Somebody Else", "998901000098")
    client = _client(user, tenant)
    for path in ("/api/v1/students", "/api/v1/guardians", "/api/v1/groups", "/api/v1/lessons"):
        response = client.get(path)
        assert response.status_code == status.HTTP_200_OK, path
        assert response.data["results"] == [], path


def test_student_cannot_read_staff_only_data(cabinet):
    client = cabinet["client"]
    assert client.get("/api/v1/staff").status_code == status.HTTP_403_FORBIDDEN
    assert client.get("/api/v1/leads").status_code == status.HTTP_403_FORBIDDEN


def test_attendance_list_filters_by_many_lessons(api_client, cabinet):
    """Staff screens read marks of many lessons in one request (lesson__in)."""
    marked = cabinet["lessons"][1]
    other = cabinet["lessons"][2]
    response = api_client.get(
        "/api/v1/attendance", {"lesson__in": f"{marked.id},{other.id}", "page_size": 100}
    )
    assert response.status_code == status.HTTP_200_OK
    rows = response.data["results"]
    assert rows and {str(row["lesson"]) for row in rows} == {str(marked.id)}
