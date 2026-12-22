"""Platform admin cabinet: second sign-in step, journal, sessions, and centre-card fixes."""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from audit.models import PlatformLog
from tenants.models import Membership, PlatformPlan, Tenant, TenantDocument
from users import two_factor
from users.models import TwoFactor, User

API = "/api/v1"
PW = "RootSecret!234"
WEB = {"HTTP_X_YAGONA_CLIENT": "web"}


@pytest.fixture(autouse=True)
def _clean_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def root(db):
    return User.objects.create_superuser(email="root@platform.test", password=PW)


@pytest.fixture
def root_client(root):
    client = APIClient()
    client.force_authenticate(root)
    return client


def sign_in(client=None, **extra):
    return (client or APIClient()).post(
        f"{API}/auth/token",
        {"identifier": "root@platform.test", "password": PW, **extra},
        format="json",
        **WEB,
    )


def enable(user):
    secret = two_factor.new_secret()
    codes, hashes = two_factor.new_recovery_codes()
    TwoFactor.objects.create(
        user=user, secret=secret, confirmed_at=timezone.now(), recovery_hashes=hashes
    )
    return secret, codes


def test_totp_matches_the_rfc_vectors():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # "12345678901234567890"
    assert two_factor.code_at(secret, 59 // 30) == "287082"
    assert two_factor.code_at(secret, 1111111109 // 30) == "081804"


def test_full_setup_then_sign_in_needs_a_code(root):
    client = APIClient()
    first = sign_in(client)
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {first.data['access']}")
    other = sign_in()
    assert client.post(f"{API}/auth/2fa/setup", {"password": "x"}, format="json").status_code == 400
    setup = client.post(f"{API}/auth/2fa/setup", {"password": PW}, format="json")
    assert setup.data["uri"].startswith("otpauth://totp/Yagona")
    assert sign_in().status_code == 200  # not confirmed yet: nothing changed
    code = two_factor.code_at(setup.data["secret"], two_factor.current_step())
    done = client.post(f"{API}/auth/2fa/confirm", {"code": code}, format="json", **WEB)
    assert done.status_code == 200, done.content
    assert len(done.data["recovery_codes"]) == two_factor.RECOVERY_COUNT

    refused = sign_in()
    assert refused.status_code == 400 and refused.json()["code"] == "otp_required"
    assert "access" not in refused.json()
    # The session that switched it on goes on, the other one does not.
    assert client.post(f"{API}/auth/refresh", {}, format="json", **WEB).status_code == 200
    stale = APIClient()
    stale.cookies["yagona_refresh"] = other.cookies["yagona_refresh"].value
    assert stale.post(f"{API}/auth/refresh", {}, format="json", **WEB).status_code == 401


def test_code_and_recovery_code_work_once(root):
    secret, codes = enable(root)
    code = two_factor.code_at(secret, two_factor.current_step())
    assert sign_in(otp=code).status_code == 200
    assert sign_in(otp=code).json()["code"] == "otp_invalid"
    assert sign_in(otp=codes[0].lower()).status_code == 200
    assert sign_in(otp=codes[0]).json()["code"] == "otp_invalid"


def test_guessing_codes_locks_the_second_step(root):
    secret, _ = enable(root)
    answers = [sign_in(otp="000000").json()["code"] for _ in range(two_factor.MAX_FAILURES)]
    assert answers[-1] == "otp_locked"
    good = two_factor.code_at(secret, two_factor.current_step())
    assert sign_in(otp=good).json()["code"] == "otp_locked"
    TwoFactor.objects.update(locked_until=timezone.now() - timedelta(seconds=1))
    assert sign_in(otp=good).status_code == 200


def test_django_admin_asks_for_the_code_too(root, client):
    secret, _ = enable(root)
    form = {"username": root.email, "password": PW}
    assert client.post("/admin/login/", form).status_code == 200
    assert "_auth_user_id" not in client.session
    form["otp"] = two_factor.code_at(secret, two_factor.current_step())
    assert client.post("/admin/login/?next=/admin/", form).status_code == 302


def test_disable_needs_password_and_code(root, root_client):
    secret, codes = enable(root)
    url = f"{API}/auth/2fa/disable"
    good = two_factor.code_at(secret, two_factor.current_step())
    wrong = root_client.post(url, {"password": "no", "code": good}, format="json")
    assert wrong.status_code == 400 and TwoFactor.objects.exists()
    bad = root_client.post(url, {"password": PW, "code": "000000"}, format="json")
    assert bad.status_code == 400 and TwoFactor.objects.exists()
    assert root_client.post(url, {"password": PW, "code": good}, format="json").status_code == 200
    assert not TwoFactor.objects.exists()


def test_console_reset(root):
    enable(root)
    call_command("reset_2fa", root.email)
    assert sign_in().status_code == 200


@pytest.mark.parametrize("path", ["auth/2fa", "platform/audit"])
def test_security_api_is_for_platform_admins(api_client, path):
    assert api_client.get(f"{API}/{path}").status_code == 403


def test_sign_ins_are_logged(root, owner):
    sign_in()
    APIClient().post(
        f"{API}/auth/token", {"identifier": root.email, "password": "wrong"}, format="json"
    )
    APIClient().post(
        f"{API}/auth/token", {"identifier": owner.email, "password": "wrong"}, format="json"
    )
    assert list(PlatformLog.objects.values_list("action", flat=True)) == [
        "auth.login_failed",
        "auth.login",
    ]


def test_centre_change_is_logged_without_the_password(root_client, tenant, owner):
    response = root_client.patch(
        f"{API}/platform/tenants/{tenant.id}",
        {"is_active": False, "owner_password": "FreshPass!789"},
        format="json",
    )
    assert response.status_code == 200, response.content
    row = PlatformLog.objects.get(action="center.update")
    assert row.changes == {"is_active": [True, False], "owner_password": "changed"}
    listed = root_client.get(f"{API}/platform/audit?group=center").json()
    assert "FreshPass" not in str(listed) and listed["count"] == 1
    assert root_client.delete(f"{API}/platform/audit").status_code == 405


def test_work_inside_a_centre_is_logged(root_client, tenant):
    root_client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    root_client.get(f"{API}/students")
    root_client.get(f"{API}/courses")
    root_client.post(f"{API}/courses", {"name": "Math"}, format="json")
    actions = list(PlatformLog.objects.order_by("id").values_list("action", flat=True))
    assert actions == ["center.open", "center.change"]


def test_password_change_keeps_the_web_session(owner):
    client = APIClient()
    first = client.post(
        f"{API}/auth/token",
        {"identifier": owner.email, "password": "StrongPass123"},
        format="json",
        **WEB,
    )
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {first.data['access']}")
    changed = client.post(
        f"{API}/me/password",
        {"current_password": "StrongPass123", "new_password": "BrandNewPass456"},
        format="json",
        **WEB,
    )
    assert "refresh" not in changed.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {changed.data['access']}")
    assert client.get(f"{API}/me").status_code == 200
    assert client.post(f"{API}/auth/refresh", {}, format="json", **WEB).status_code == 200


def test_editing_a_centre_does_not_unblock_its_owner(root_client, tenant, owner):
    owner.is_active = False
    owner.save()
    root_client.patch(
        f"{API}/platform/tenants/{tenant.id}", {"owner_first_name": "New"}, format="json"
    )
    owner.refresh_from_db()
    assert owner.first_name == "New" and owner.is_active is False


def test_centre_on_a_retired_plan_can_still_be_edited(root_client, tenant):
    PlatformPlan.objects.update_or_create(code="old", defaults={"name": "Old", "is_active": False})
    Tenant.objects.filter(pk=tenant.pk).update(plan="old")
    url = f"{API}/platform/tenants/{tenant.id}"
    assert root_client.patch(url, {"plan": "old", "city": "X"}, format="json").status_code == 200
    Tenant.objects.filter(pk=tenant.pk).update(plan="business")
    assert root_client.patch(url, {"plan": "old"}, format="json").status_code == 400


def test_platform_documents_use_signed_links(root_client, tenant, settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path
    TenantDocument.objects.create(
        tenant=tenant, original_name="c.pdf", file=SimpleUploadedFile("c.pdf", b"%PDF-1.4 x")
    )
    link = root_client.get(f"{API}/platform/tenants/{tenant.id}").json()["documents"][0]["file"]
    assert "/api/v1/files/" in link and "/media/" not in link
    assert APIClient().get(link).status_code == 200


def test_centre_list_query_count_does_not_grow(root_client, django_assert_max_num_queries):
    for index in range(12):
        user = User.objects.create_user(email=f"o{index}@x.test", password="x")
        centre = Tenant.objects.create(name=f"C{index}", slug=f"c{index}")
        Membership.objects.create(tenant=centre, user=user, role=Membership.Role.OWNER)
    with django_assert_max_num_queries(6):
        rows = root_client.get(f"{API}/platform/tenants").json()["results"]
    assert rows[0]["owner"]["email"] == "o0@x.test"


def test_owner_contact_can_be_cleared_while_the_other_remains(root_client, tenant, owner):
    url = f"{API}/platform/tenants/{tenant.id}"
    owner.phone = "+998901112233"
    owner.save()
    assert root_client.patch(url, {"owner_email": ""}, format="json").status_code == 200
    owner.refresh_from_db()
    assert not owner.email and owner.phone == "+998901112233"
    assert root_client.patch(url, {"owner_phone": ""}, format="json").status_code == 400
    owner.refresh_from_db()
    assert owner.phone == "+998901112233"
