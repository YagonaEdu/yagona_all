from datetime import timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from tenants.models import Membership
from users.models import User


@pytest.fixture
def student_cabinet(tenant, academic_setup):
    from academics.models import Enrollment
    from attendance.models import Attendance
    from billing.models import Invoice
    from scheduling.models import Lesson
    from students.models import Guardian, Student, StudentGuardian

    course, group, room = academic_setup
    user = User.objects.create_user(phone="998901000011", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    me = Student.objects.create(
        tenant=tenant, full_name="Me", phone="998901000011", status=Student.Status.ACTIVE, user=user
    )
    other = Student.objects.create(
        tenant=tenant, full_name="Other", phone="998901000012", status=Student.Status.ACTIVE
    )
    now = timezone.now()
    lesson = Lesson.objects.create(
        tenant=tenant,
        group=group,
        teacher=group.teacher,
        room=room,
        starts_at=now - timedelta(days=1),
        ends_at=now - timedelta(days=1) + timedelta(hours=1),
    )
    for student, mark in ((me, "present"), (other, "absent")):
        Enrollment.objects.create(
            tenant=tenant, student=student, group=group, status="active", joined_at=now.date()
        )
        Attendance.objects.create(tenant=tenant, lesson=lesson, student=student, status=mark)
        guardian = Guardian.objects.create(
            tenant=tenant,
            full_name=f"Parent of {student.full_name}",
            phone=f"99890700{student.phone[-4:]}",
        )
        StudentGuardian.objects.create(tenant=tenant, student=student, guardian=guardian)
        Invoice.objects.create(
            tenant=tenant,
            number=f"INV-{student.full_name}",
            student=student,
            amount=Decimal("100000"),
            due_at=now + timedelta(days=5),
        )
    return user, me, other


def _client(user, tenant, jwt=False):
    client = APIClient()
    if jwt:
        client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}",
            HTTP_X_TENANT_ID=str(tenant.id),
        )
    else:
        client.force_authenticate(user)
        client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def _batch(client, paths):
    return client.post("/api/v1/batch", {"requests": paths}, format="json")


@pytest.mark.django_db
@pytest.mark.parametrize("jwt", [False, True])
def test_batch_returns_the_same_as_direct_requests(tenant, student_cabinet, jwt):
    user, me, other = student_cabinet
    client = _client(user, tenant, jwt=jwt)
    paths = [
        f"/attendance?student={me.id}&page_size=500",
        f"/student-guardians?student={me.id}&page_size=50",
        "/guardians?page_size=50",
        f"/enrollments?student={me.id}&page_size=100",
        f"/invoices?student={me.id}&page_size=100",
        "/lessons?page_size=100&ordering=-starts_at",
        "/notifications/unread-count",
    ]
    response = _batch(client, paths)
    assert response.status_code == 200
    items = response.json()["responses"]
    assert len(items) == len(paths)
    for path, item in zip(paths, items, strict=True):
        direct = client.get("/api/v1" + path)
        assert item["status"] == direct.status_code, path
        assert item["data"] == direct.json(), path


@pytest.mark.django_db
def test_batch_does_not_show_other_students_data(tenant, student_cabinet):
    user, me, other = student_cabinet
    client = _client(user, tenant)
    items = _batch(
        client,
        [f"/attendance?student={other.id}", "/attendance?page_size=500", "/guardians?page_size=50"],
    ).json()["responses"]
    assert items[0]["data"]["results"] == []
    assert {row["student"] for row in items[1]["data"]["results"]} == {str(me.id)}
    assert [row["full_name"] for row in items[2]["data"]["results"]] == ["Parent of Me"]


@pytest.mark.django_db
def test_batch_keeps_each_status(tenant, student_cabinet):
    user, _, _ = student_cabinet
    client = _client(user, tenant)
    items = _batch(client, ["/staff?page_size=100", "/no-such-endpoint", "/me"]).json()["responses"]
    assert items[0]["status"] == client.get("/api/v1/staff?page_size=100").status_code == 403
    assert items[1]["status"] == 404
    assert items[2]["status"] == 200


@pytest.mark.django_db
def test_batch_without_tenant_header_behaves_like_direct_requests(student_cabinet):
    user, _, _ = student_cabinet
    client = APIClient()
    client.force_authenticate(user)
    item = _batch(client, ["/groups?page_size=100"]).json()["responses"][0]
    assert item["status"] == client.get("/api/v1/groups?page_size=100").status_code == 400


@pytest.mark.django_db
@pytest.mark.parametrize(
    "paths",
    [
        ["/batch"],
        ["/batch/"],
        ["groups"],
        ["//evil.example/groups"],
        ["/groups/../admin"],
        ["/groups"] * 26,
        [],
    ],
)
def test_batch_rejects_bad_input(tenant, student_cabinet, paths):
    user, _, _ = student_cabinet
    assert _batch(_client(user, tenant), paths).status_code == 400


@pytest.mark.django_db
def test_batch_requires_login(tenant):
    client = APIClient()
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    assert _batch(client, ["/me"]).status_code == 401
