"""Security limits: AI cap reservation, throttles, demo seeds, vocab scope, file link age."""

import time
from datetime import date

import pytest
from django.core import signing
from django.core.cache import cache
from django.core.files.base import ContentFile
from django.core.management.base import CommandError
from rest_framework.test import APIClient

from academics.models import Group
from ai import providers, service
from ai.models import AIUsage
from core import files
from core.batch import BatchThrottle
from core.management.demo_guard import ensure_demo_seed_allowed
from tenants.models import Membership, Tenant, TenantDocument
from users.models import User
from users.throttles import LoginIdentifierThrottle, SensitiveThrottle
from vocab.models import VocabList

API = "/api/v1"


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)
    yield
    cache.clear()


class FakeRequest:
    def __init__(self, tenant):
        self.tenant = tenant
        self.membership = None


# --- 8: sane default AI cap -------------------------------------------------------------


@pytest.mark.django_db
def test_new_centre_has_ai_limits():
    tenant = Tenant.objects.create(name="Fresh", slug="fresh")
    assert tenant.ai_monthly_token_limit == 2_000_000
    assert tenant.ai_monthly_request_limit == 3000


# --- 9: reservation is atomic -----------------------------------------------------------


@pytest.mark.django_db
def test_parallel_call_sees_the_reservation_of_a_running_one(tenant):
    tenant.ai_monthly_request_limit = 1
    tenant.ai_monthly_token_limit = None
    tenant.save()
    request = FakeRequest(tenant)
    inner = {}

    def outer_demo():
        # Second request arrives while the first is still waiting for the model.
        with pytest.raises(service.AIServiceError) as exc:
            service.run(request, "tutor", "p", "s", demo=lambda: {"ok": 2})
        inner["code"] = exc.value.get_codes()
        return {"ok": 1}

    assert service.run(request, "tutor", "p", "s", demo=outer_demo).data == {"ok": 1}
    assert inner["code"] == "ai_limit_reached"
    assert AIUsage.objects.filter(tenant=tenant).count() == 1


@pytest.mark.django_db
def test_failed_call_releases_its_reservation(tenant):
    tenant.ai_monthly_request_limit = 1
    tenant.save()

    def boom():
        raise RuntimeError("model crashed")

    with pytest.raises(RuntimeError):
        service.run(FakeRequest(tenant), "tutor", "p", "s", demo=boom)
    row = AIUsage.objects.get()
    assert row.success is False
    assert service.month_usage(tenant)["requests"] == 0


# --- 10: throttles ----------------------------------------------------------------------


@pytest.fixture
def user(db):
    return User.objects.create_user(email="u@example.com", phone="998901234500", password="StrongPass123")


def test_change_password_is_throttled(user, monkeypatch):
    monkeypatch.setitem(SensitiveThrottle.THROTTLE_RATES, "sensitive", "2/min")
    client = APIClient()
    client.force_authenticate(user)
    codes = [client.post(f"{API}/me/password", {}, format="json").status_code for _ in range(3)]
    assert codes[:2] == [400, 400] and codes[2] == 429


def test_me_patch_throttled_but_get_is_not(user, monkeypatch):
    monkeypatch.setitem(SensitiveThrottle.THROTTLE_RATES, "sensitive", "2/min")
    client = APIClient()
    client.force_authenticate(user)
    assert [client.get(f"{API}/me").status_code for _ in range(4)] == [200] * 4
    codes = [client.patch(f"{API}/me", {}, format="json").status_code for _ in range(3)]
    assert codes[2] == 429 and 429 not in codes[:2]


def test_batch_is_throttled(user, monkeypatch):
    monkeypatch.setitem(BatchThrottle.THROTTLE_RATES, "batch", "2/min")
    client = APIClient()
    client.force_authenticate(user)
    codes = [
        client.post(f"{API}/batch", {"requests": ["/me"]}, format="json").status_code
        for _ in range(3)
    ]
    assert codes[2] == 429 and codes[0] != 429


# --- 12: demo seeds only in DEBUG -------------------------------------------------------


def test_demo_seed_refused_without_debug(settings):
    settings.DEBUG = False
    settings.DEMO_SEED_WITHOUT_DEBUG = False
    with pytest.raises(CommandError):
        ensure_demo_seed_allowed()


def test_demo_seed_allowed_in_debug(settings):
    settings.DEBUG = True
    settings.DEMO_SEED_ALLOWED = True
    ensure_demo_seed_allowed()


# --- 13: identifier throttle keyed by IP ------------------------------------------------


def test_login_lockout_does_not_cross_ips(db, monkeypatch):
    monkeypatch.setitem(LoginIdentifierThrottle.THROTTLE_RATES, "login_identifier", "2/min")
    client = APIClient()

    def attempt(ip):
        return client.post(
            f"{API}/auth/token",
            {"identifier": "victim@example.com", "password": "bad"},
            format="json",
            REMOTE_ADDR=ip,
        ).status_code

    assert [attempt("1.1.1.1") for _ in range(3)][2] == 429
    assert attempt("2.2.2.2") != 429


# --- 17: vocab scope for teachers -------------------------------------------------------


@pytest.fixture
def teacher_client(tenant, teacher_membership):
    client = APIClient()
    client.force_authenticate(teacher_membership.user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def test_teacher_cannot_make_centre_wide_list(teacher_client, academic_setup):
    _course, group, _room = academic_setup
    bad = teacher_client.post(f"{API}/vocab-lists", {"title": "Wide"})
    assert bad.status_code == 400
    ok = teacher_client.post(f"{API}/vocab-lists", {"title": "Mine", "group": str(group.id)})
    assert ok.status_code == 201, ok.data


def test_teacher_cannot_blank_group_on_update(teacher_client, academic_setup, tenant):
    _course, group, _room = academic_setup
    created = teacher_client.post(f"{API}/vocab-lists", {"title": "Mine", "group": str(group.id)})
    response = teacher_client.patch(f"{API}/vocab-lists/{created.data['id']}", {"group": None, "course": None}, format="json")
    assert response.status_code == 400


def test_owner_may_make_centre_wide_list(api_client):
    assert api_client.post(f"{API}/vocab-lists", {"title": "Wide"}).status_code == 201


def test_teacher_exam_needs_usable_list(teacher_client, academic_setup, tenant, owner):
    course, group, _room = academic_setup
    hidden = VocabList.objects.create(
        tenant=tenant, title="Draft", group=group, course=course, created_by=owner, is_published=False
    )
    payload = {"title": "E", "group": str(group.id), "list": str(hidden.id)}
    assert teacher_client.post(f"{API}/vocab-exams", payload).status_code == 400
    hidden.is_published = True
    hidden.save()
    assert teacher_client.post(f"{API}/vocab-exams", payload).status_code == 201


# --- 18: tenant documents link lifetime -------------------------------------------------


def _token_age(monkeypatch, instance, seconds, field="file"):
    token = files.signed_file_url(instance, field).rsplit("/", 1)[1]
    real = time.time
    monkeypatch.setattr(signing.time, "time", lambda: real() + seconds)
    return token


@pytest.mark.django_db
def test_tenant_document_link_dies_after_ten_minutes(tenant, monkeypatch, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    doc = TenantDocument.objects.create(tenant=tenant, original_name="c.pdf")
    doc.file.save("c.pdf", ContentFile(b"%PDF-1.4"))
    token = _token_age(monkeypatch, doc, 11 * 60)
    assert APIClient().get(f"{API}/files/{token}").status_code == 404


@pytest.mark.django_db
def test_tenant_document_link_works_within_ten_minutes(tenant, monkeypatch, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    doc = TenantDocument.objects.create(tenant=tenant, original_name="c.pdf")
    doc.file.save("c.pdf", ContentFile(b"%PDF-1.4"))
    token = _token_age(monkeypatch, doc, 5 * 60)
    assert APIClient().get(f"{API}/files/{token}").status_code == 200


@pytest.mark.django_db
def test_other_files_keep_one_hour(tenant, monkeypatch, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    user = User.objects.create_user(phone="998901234511", password="StrongPass123")
    user.photo.save("p.png", ContentFile(b"\x89PNG\r\n\x1a\n"))
    token = _token_age(monkeypatch, user, 30 * 60, "photo")
    assert APIClient().get(f"{API}/files/{token}").status_code == 200
