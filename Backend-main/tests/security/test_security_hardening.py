"""Regression tests for the 2026-11-02 hardening pass (signed files, notifications, login
throttles, logout, staff/documents, enrollments, vocab, materials, webhook, health)."""

from datetime import date, timedelta
from unittest import mock

import httpx
import pytest
from django.core import signing
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import DatabaseError, IntegrityError
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from tenants.models import Membership
from tests.security.test_security import PDF, PW, client_for, login, member
from users.models import User


def _outbox(tenant, attempts=3):
    from notifications.models import NotificationContact
    from notifications.services import queue_notification
    from students.models import Student

    student = Student.objects.create(
        tenant=tenant, full_name="S", phone=f"99890{Student.objects.count():07d}"
    )
    contact = NotificationContact.objects.create(
        tenant=tenant,
        student=student,
        address=str(100000 + Student.objects.count()),
        is_verified=True,
    )
    message = queue_notification(contact=contact, body="Hi")
    message.attempts = attempts
    message.save(update_fields=["attempts"])
    return message


def test_telegram_token_never_lands_in_last_error(alpha, settings):
    from notifications.tasks import deliver_notification

    settings.TELEGRAM_BOT_TOKEN = "123456:SECRET-token"
    url = f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage"
    request = httpx.Request("POST", url)
    for error in (
        httpx.HTTPStatusError(
            "boom " + url, request=request, response=httpx.Response(500, request=request)
        ),
        httpx.ConnectError("cannot reach " + url),
    ):
        message = _outbox(alpha)
        with mock.patch("notifications.tasks.httpx.post", side_effect=error):
            deliver_notification.run(str(message.id))
        message.refresh_from_db()
        assert message.status == "failed"
        assert message.last_error and "SECRET-token" not in message.last_error


def _material(tenant, name, content):
    from assignments.models import TeachingMaterial

    teacher = member(
        tenant, Membership.Role.TEACHER, email=f"m{TeachingMaterial.objects.count()}@a.test"
    )
    return TeachingMaterial.objects.create(
        tenant=tenant,
        teacher=teacher,
        title="m",
        material_type="file",
        file=SimpleUploadedFile(name, content),
    )


def _path(material):
    from core.files import signed_file_url

    return signed_file_url(material)


def test_signed_range_response_is_capped_and_streamed(alpha, settings, tmp_path, monkeypatch):
    settings.MEDIA_ROOT = str(tmp_path)
    monkeypatch.setattr("core.files.MAX_RANGE_BYTES", 100)
    material = _material(alpha, "notes.pdf", PDF + b"1" * 1000)
    response = APIClient().get(_path(material), HTTP_RANGE="bytes=0-")
    assert response.status_code == 206
    assert response["Content-Length"] == "100"
    assert len(b"".join(response.streaming_content)) == 100


def test_signed_html_is_forced_to_download_with_nosniff(alpha, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    for name, inline in (("page.html", False), ("pic.svg", False), ("notes.pdf", True)):
        material = _material(alpha, name, b"<script>alert(1)</script>")
        response = APIClient().get(_path(material))
        assert response.status_code == 200
        assert response["X-Content-Type-Options"] == "nosniff"
        assert ("Content-Security-Policy" in response) is (not inline)
        assert response["Content-Disposition"].startswith("inline" if inline else "attachment")


def test_signed_token_without_tenant_is_rejected_for_tenant_models(alpha, settings, tmp_path):
    from core.files import FILE_URL_SALT

    settings.MEDIA_ROOT = str(tmp_path)
    material = _material(alpha, "notes.pdf", PDF)
    token = signing.dumps(
        {"m": "assignments.TeachingMaterial", "pk": str(material.pk), "f": "file", "t": ""},
        salt=FILE_URL_SALT,
    )
    assert APIClient().get(f"/api/v1/files/{token}").status_code == 404


def test_login_throttle_shared_across_phone_prefixes(alpha, monkeypatch):
    from django.core.cache import cache

    from users.throttles import LoginIdentifierThrottle

    monkeypatch.setattr(LoginIdentifierThrottle, "THROTTLE_RATES", {"login_identifier": "5/min"})
    cache.clear()
    codes = [
        login(phone, f"wrong{i}").status_code
        for i, phone in enumerate(["+998901234567", "+7901234567"] * 4)
    ]
    cache.clear()
    assert 429 in codes[5:]


def test_logout_validates_the_refresh_token(alpha):
    me = member(alpha, Membership.Role.OWNER, email="own@a.test")
    member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    other_refresh = login("adm@a.test", PW).json()["refresh"]
    my_refresh = login("own@a.test", PW).json()["refresh"]
    client = client_for(me.user, alpha)

    def refresh(token):
        return APIClient().post("/api/v1/auth/refresh", {"refresh": token}, format="json")

    def logout(token):
        return client.post("/api/v1/auth/logout", {"refresh": token}, format="json")

    assert logout("garbage").status_code == 400
    assert logout(other_refresh).status_code == 400
    assert refresh(other_refresh).status_code == 200  # the other session survived
    assert logout(my_refresh).status_code < 300
    assert refresh(my_refresh).status_code == 401


def test_staff_create_refuses_platform_accounts_and_weak_passwords(alpha):
    User.objects.create_superuser(email="root@platform.test", password="RootSecret!234")
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    client = client_for(owner.user, alpha)

    def create(**extra):
        return client.post(
            "/api/v1/staff", {"role": "teacher", "password": PW, **extra}, format="json"
        )

    assert create(email="root@platform.test").status_code == 400
    assert create(email="weak@a.test", password="123").status_code == 400
    assert create(email="ok@a.test").status_code == 201


@pytest.mark.parametrize(
    "name,content",
    [
        ("x.html", b"<script>1</script>"),
        ("x.svg", b"<svg onload=alert(1)>"),
        ("x.pdf", b"<html></html>"),
    ],
)
def test_tenant_documents_need_allowed_extension_and_matching_content(db, name, content):
    from tenants.services import provision_center

    with pytest.raises(ValidationError):
        provision_center(
            name="Doc Center",
            owner_email="doc@a.test",
            owner_password=PW,
            documents=[{"kind": "other", "title": "t", "file": SimpleUploadedFile(name, content)}],
        )


def _group(tenant, capacity=5):
    from academics.models import Course, Group

    n = Group.objects.count()
    teacher = member(tenant, Membership.Role.TEACHER, email=f"t{n}@a.test")
    course = Course.objects.create(tenant=tenant, name=f"English{n}")
    return Group.objects.create(
        tenant=tenant,
        course=course,
        name=f"G{n}",
        teacher=teacher,
        capacity=capacity,
        start_date=date.today(),
        end_date=date.today() + timedelta(days=30),
        status=Group.Status.ACTIVE,
    )


def test_enrollment_patch_cannot_move_student_or_exceed_capacity(alpha):
    from academics.models import Enrollment
    from students.models import Student

    admin = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    one, two = _group(alpha, capacity=1), _group(alpha, capacity=1)
    first = Student.objects.create(tenant=alpha, full_name="A", phone="+998911111111")
    second = Student.objects.create(tenant=alpha, full_name="B", phone="+998922222222")
    e1 = Enrollment.objects.create(tenant=alpha, student=first, group=one, joined_at=date.today())
    e2 = Enrollment.objects.create(
        tenant=alpha, student=second, group=one, joined_at=date.today(), status="cancelled"
    )
    client = client_for(admin.user, alpha)

    def patch(enrollment, data):
        return client.patch(f"/api/v1/enrollments/{enrollment.id}", data, format="json")

    assert patch(e1, {"group": str(two.id)}).status_code == 400
    assert patch(e1, {"student": str(second.id)}).status_code == 400
    assert patch(e2, {"status": "active"}).status_code == 400  # group one is full
    e1.refresh_from_db()
    e2.refresh_from_db()
    assert e1.group_id == one.id and e2.status == "cancelled"


def test_teacher_cannot_build_exam_on_a_foreign_vocab_list(alpha):
    from vocab.models import VocabList

    teacher = member(alpha, Membership.Role.TEACHER, email="t@a.test")
    mine, theirs = _group(alpha), _group(alpha)
    mine.teacher = teacher
    mine.save()
    foreign = VocabList.objects.create(
        tenant=alpha, title="Theirs", group=theirs, is_published=True
    )
    response = client_for(teacher.user, alpha).post(
        "/api/v1/vocab-exams",
        {"title": "T", "group": str(mine.id), "list": str(foreign.id), "is_published": True},
    )
    assert response.status_code == 400, response.content


def test_teacher_material_requires_own_group(alpha):
    teacher = member(alpha, Membership.Role.TEACHER, email="t@a.test")
    group = _group(alpha)
    group.teacher = teacher
    group.save()
    client = client_for(teacher.user, alpha)
    base = {"title": "m", "material_type": "link", "link": "https://example.com"}
    assert client.post("/api/v1/materials", base, format="json").status_code == 400
    ok = client.post("/api/v1/materials", {**base, "group": str(group.id)}, format="json")
    assert ok.status_code == 201, ok.content


def test_payment_webhook_is_idempotent(alpha, settings, monkeypatch):
    import time

    from billing.models import PaymentEvent
    from billing.providers import sign_webhook, webhook_signing_key

    settings.PAYMENT_WEBHOOK_SECRET = "s3cret"
    url = f"/api/v1/payments/webhooks/{alpha.id}/click"
    body = b'{"external_id": "evt-1"}'
    key = webhook_signing_key(alpha.id, "click")

    def post(signature=None):
        signature = signature or sign_webhook(key, int(time.time()), body)
        return APIClient().post(
            url, body, content_type="application/json", HTTP_X_WEBHOOK_SIGNATURE=signature
        )

    now = int(time.time())
    assert post("t=1,v1=wrong").status_code == 403
    # The master secret itself, another centre's key and a stale signature are all refused.
    assert post(sign_webhook("s3cret", now, body)).status_code == 403
    assert post(sign_webhook(webhook_signing_key("other", "click"), now, body)).status_code == 403
    assert post(sign_webhook(key, now - 3600, body)).status_code == 403
    # A signature for one body does not cover another.
    tampered = APIClient().post(
        url,
        b'{"external_id": "evt-2"}',
        content_type="application/json",
        HTTP_X_WEBHOOK_SIGNATURE=sign_webhook(key, now, body),
    )
    assert tampered.status_code == 403
    first, again = post(), post()
    assert (first.json()["created"], again.json()["created"]) == (True, False)
    assert first.json()["event_id"] == again.json()["event_id"]
    assert PaymentEvent.objects.filter(external_id="evt-1").count() == 1

    def lost_race(self, *args, **kwargs):
        raise IntegrityError("duplicate")

    monkeypatch.setattr(type(PaymentEvent.objects), "get_or_create", lost_race)
    raced = post()
    assert raced.status_code == 202 and raced.json()["created"] is False


def test_garbage_datetime_filter_is_400_not_500(alpha):
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    response = client_for(owner.user, alpha).get("/api/v1/lessons", {"starts_at_from": "garbage"})
    assert response.status_code == 400


def test_health_ready_is_503_when_database_is_down(db):
    with mock.patch("core.views.connection.cursor", side_effect=DatabaseError("down")):
        assert APIClient().get("/api/v1/health/ready").status_code == 503
    assert APIClient().get("/api/v1/health/ready").status_code == 200


def test_request_id_header_is_sanitised(db):
    client = APIClient()
    good = client.get("/api/v1/health/live", HTTP_X_REQUEST_ID="abc-123_DEF.4")
    assert good["X-Request-ID"] == "abc-123_DEF.4"
    for bad in ("short", "has space in it!", "a" * 65, "x;y,z12345"):
        rid = client.get("/api/v1/health/live", HTTP_X_REQUEST_ID=bad)["X-Request-ID"]
        assert rid != bad and len(rid) == 32


def test_staff_create_refuses_student_accounts(alpha, beta):
    member(beta, Membership.Role.STUDENT, email="kid@b.test")
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    response = client_for(owner.user, alpha).post(
        "/api/v1/staff", {"role": "teacher", "email": "kid@b.test", "password": PW}, format="json"
    )
    assert response.status_code == 400
    assert not Membership.objects.filter(tenant=alpha, user__email="kid@b.test").exists()


def test_student_email_alone_never_links_another_account(alpha):
    victim = User.objects.create_user(email="victim@x.test", phone="+998935555555", password=PW)
    admin = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    response = client_for(admin.user, alpha).post(
        "/api/v1/students",
        {"full_name": "Fake", "phone": "+998936666666", "email": "victim@x.test"},
        format="json",
    )
    assert response.status_code == 400
    assert not Membership.objects.filter(user=victim).exists()


def test_new_center_never_resets_a_used_accounts_password(alpha, db):
    from tenants.services import provision_center

    used = member(alpha, Membership.Role.TEACHER, email="busy@a.test").user
    provision_center(name="Second", owner_email="busy@a.test", owner_password="Other!Pass987")
    used.refresh_from_db()
    assert used.check_password(PW)
    User.objects.create_superuser(email="root@platform.test", password="RootSecret!234")
    with pytest.raises(ValidationError):
        provision_center(name="Third", owner_email="root@platform.test", owner_password=PW)


def test_changing_login_contacts_needs_current_password(alpha):
    user = member(alpha, Membership.Role.TEACHER, email="me@a.test").user
    client = client_for(user, alpha)
    same = {"first_name": "New", "email": "me@a.test"}
    assert client.patch("/api/v1/me", same, format="json").status_code == 200
    moved = {"email": "attacker@x.test"}
    assert client.patch("/api/v1/me", moved, format="json").status_code == 400
    wrong = {**moved, "current_password": "nope"}
    assert client.patch("/api/v1/me", wrong, format="json").status_code == 400
    ok = client.patch("/api/v1/me", {**moved, "current_password": PW}, format="json")
    assert ok.status_code == 200
    user.refresh_from_db()
    assert user.email == "attacker@x.test"
