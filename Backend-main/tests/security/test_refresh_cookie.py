"""Web refresh token lives in an httpOnly cookie; the mobile app keeps using the JSON body."""

import pytest
from django.conf import settings
from django.core.cache import cache
from rest_framework.test import APIClient

from users.models import User

API = "/api/v1/auth"
WEB = {"HTTP_X_YAGONA_CLIENT": "web"}
NAME = settings.REFRESH_COOKIE_NAME


@pytest.fixture(autouse=True)
def _reset():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def user(db):
    return User.objects.create_user(email="web@example.com", password="Passw0rd!x1")


def login(client, **extra):
    return client.post(
        f"{API}/token", {"identifier": "web@example.com", "password": "Passw0rd!x1"}, format="json", **extra
    )


def test_web_login_sets_httponly_cookie_and_drops_refresh_from_body(user):
    client = APIClient()
    res = login(client, **WEB)
    assert res.status_code == 200
    assert "refresh" not in res.data and res.data["access"]
    cookie = res.cookies[NAME]
    assert cookie.value
    assert cookie["httponly"] and cookie["samesite"] == "Lax"
    assert cookie["path"] == "/api/v1/auth/"
    assert int(cookie["max-age"]) == 7 * 24 * 3600
    assert cookie["secure"] == ("" if not settings.REFRESH_COOKIE_SECURE else True)


def test_login_without_header_keeps_body_flow(user):
    res = login(APIClient())
    assert res.data["refresh"] and NAME not in res.cookies


def test_cookie_refresh_rotates_and_blacklists_old(user):
    client = APIClient()
    first = login(client, **WEB).cookies[NAME].value
    res = client.post(f"{API}/refresh", {}, format="json", **WEB)
    assert res.status_code == 200
    assert res.data["access"] and "refresh" not in res.data
    rotated = res.cookies[NAME].value
    assert rotated and rotated != first
    # The old token is blacklisted: replaying it fails and clears the cookie.
    client.cookies[NAME] = first
    bad = client.post(f"{API}/refresh", {}, format="json", **WEB)
    assert bad.status_code == 401
    assert bad.cookies[NAME].value == ""


def test_cookie_refresh_requires_web_header(user):
    client = APIClient()
    login(client, **WEB)
    res = client.post(f"{API}/refresh", {}, format="json")
    assert res.status_code == 403


def test_body_refresh_from_app_unchanged(user):
    refresh = login(APIClient()).data["refresh"]
    res = APIClient().post(f"{API}/refresh", {"refresh": refresh}, format="json")
    assert res.status_code == 200
    assert res.data["access"] and res.data["refresh"] != refresh
    assert NAME not in res.cookies


def test_legacy_body_refresh_with_web_header_migrates_to_cookie(user):
    refresh = login(APIClient()).data["refresh"]
    res = APIClient().post(f"{API}/refresh", {"refresh": refresh}, format="json", **WEB)
    assert res.status_code == 200 and "refresh" not in res.data
    assert res.cookies[NAME].value


def test_refresh_without_any_token_is_rejected(user):
    res = APIClient().post(f"{API}/refresh", {}, format="json", **WEB)
    assert res.status_code == 400


def test_logout_with_cookie_blacklists_and_deletes_cookie(user):
    client = APIClient()
    access = login(client, **WEB).data["access"]
    old = client.cookies[NAME].value
    res = client.post(f"{API}/logout", {}, format="json", HTTP_AUTHORIZATION=f"Bearer {access}", **WEB)
    assert res.status_code == 204
    assert res.cookies[NAME].value == ""
    fresh = APIClient()
    fresh.cookies[NAME] = old
    assert fresh.post(f"{API}/refresh", {}, format="json", **WEB).status_code == 401


def test_logout_cookie_without_header_is_forbidden(user):
    client = APIClient()
    access = login(client, **WEB).data["access"]
    res = client.post(f"{API}/logout", {}, format="json", HTTP_AUTHORIZATION=f"Bearer {access}")
    assert res.status_code == 403


def test_logout_body_flow_unchanged(user):
    data = login(APIClient()).data
    res = APIClient().post(
        f"{API}/logout",
        {"refresh": data["refresh"]},
        format="json",
        HTTP_AUTHORIZATION=f"Bearer {data['access']}",
    )
    assert res.status_code == 204 and NAME not in res.cookies
    assert APIClient().post(f"{API}/refresh", {"refresh": data["refresh"]}, format="json").status_code == 401


def test_cors_allows_credentials_and_client_header():
    assert settings.CORS_ALLOW_CREDENTIALS is True
    assert "x-yagona-client" in settings.CORS_ALLOW_HEADERS
    assert not getattr(settings, "CORS_ALLOW_ALL_ORIGINS", False)
