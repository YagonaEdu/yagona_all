import json
from datetime import date, timedelta

import httpx
import pytest
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Enrollment, Group
from ai import parent_report, providers
from ai.tasks import send_weekly_parent_reports
from attendance.models import Attendance
from notifications.models import NotificationContact, NotificationOutbox
from scheduling.models import Lesson
from students.models import Guardian, Student, StudentGuardian
from tenants.models import Membership
from users.models import User

API = "/api/v1/ai/parent-reports"


@pytest.fixture(autouse=True)
def _isolated(settings, monkeypatch):
    settings.TELEGRAM_BOT_TOKEN = ""
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def family(tenant, academic_setup, teacher_membership, owner):
    _course, group, room = academic_setup
    student = Student.objects.create(
        tenant=tenant, full_name="Alisher Karimov", phone="+998901234567"
    )
    Enrollment.objects.create(tenant=tenant, student=student, group=group, joined_at=date.today())
    mum = Guardian.objects.create(
        tenant=tenant, full_name="Dilnoza Karimova", phone="+998907654321"
    )
    StudentGuardian.objects.create(tenant=tenant, student=student, guardian=mum, is_primary=True)
    NotificationContact.objects.create(
        tenant=tenant, guardian=mum, address="tg-mum", is_verified=True, is_active=True
    )
    now = timezone.now()
    for days, status in ((1, "present"), (3, "late"), (5, "absent")):
        lesson = Lesson.objects.create(
            tenant=tenant,
            group=group,
            teacher=teacher_membership,
            room=room,
            starts_at=now - timedelta(days=days),
            ends_at=now - timedelta(days=days) + timedelta(hours=1),
        )
        Attendance.objects.create(tenant=tenant, lesson=lesson, student=student, status=status)
    return {
        "student": student,
        "group": group,
        "owner": client_for(owner, tenant),
        "teacher": client_for(teacher_membership.user, tenant),
    }


@pytest.mark.django_db
def test_facts_and_template(family):
    data = parent_report.facts(family["student"])
    assert (data["name"], data["lessons"], data["present"], data["late"], data["absent"]) == (
        "Alisher",
        3,
        1,
        1,
        1,
    )
    for language in ("uz", "ru", "en"):
        text = parent_report.template_report(data, language, "Alpha Center")
        assert "Alisher" in text and len(text) <= parent_report.MAX_CHARS
    assert "2 из 3" in parent_report.template_report(data, "ru")


@pytest.mark.django_db
def test_preview_in_demo_mode_names_the_parent(family):
    response = family["owner"].post(
        f"{API}/preview", {"student": str(family["student"].id), "language": "ru"}, format="json"
    )
    assert response.status_code == 200, response.data
    body = response.data
    assert body["demo"] is True and "Alisher" in body["text"]
    assert body["recipients"] == [{"kind": "parent", "name": "Dilnoza Karimova"}]
    assert NotificationOutbox.objects.count() == 0  # preview sends nothing


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_model_sees_first_name_and_numbers_only(family, monkeypatch):
    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        reply = {"text": "Salom! " + "a" * 900}
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    response = family["owner"].post(
        f"{API}/preview", {"student": str(family["student"].id)}, format="json"
    )
    assert response.status_code == 200
    assert len(response.data["text"]) <= parent_report.MAX_CHARS
    payload = json.dumps(sent[0], ensure_ascii=False)
    for secret in ("Karimov", "998901234567", "998907654321", "Dilnoza"):
        assert secret not in payload
    assert "Alisher" in payload


@pytest.mark.django_db
def test_send_queues_teacher_text_to_parents(family):
    response = family["teacher"].post(
        f"{API}/send",
        {"student": str(family["student"].id), "text": "Alisher bu hafta yaxshi o‘qidi."},
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["sent"] == 1 and response.data["queued_only"] is True
    message = NotificationOutbox.objects.get()
    assert message.rendered_body == "Alisher bu hafta yaxshi o‘qidi."
    assert message.contact.address == "tg-mum"


@pytest.mark.django_db
def test_send_without_contacts_is_400(family, tenant):
    NotificationContact.objects.all().delete()
    response = family["owner"].post(
        f"{API}/send", {"student": str(family["student"].id)}, format="json"
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_teacher_cannot_report_on_other_groups(family, tenant, academic_setup):
    other = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900003344", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    Group.objects.create(tenant=tenant, course=academic_setup[0], name="Other", teacher=other)
    client = client_for(other.user, tenant)
    body = {"student": str(family["student"].id)}
    assert client.post(f"{API}/preview", body, format="json").status_code == 404
    assert client.post(f"{API}/send", body, format="json").status_code == 404


@pytest.mark.django_db
def test_weekly_task_queues_one_report_per_contact(family, other_tenant):
    lonely = Student.objects.create(tenant=family["student"].tenant, full_name="No Contact")
    assert lonely.notification_contacts.count() == 0
    result = send_weekly_parent_reports()
    assert result[str(family["student"].tenant_id)] == 1
    assert result[str(other_tenant.id)] == 0
    assert "Alisher" in NotificationOutbox.objects.get().rendered_body
