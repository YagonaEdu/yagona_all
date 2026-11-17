import json
import logging

import httpx
from django.conf import settings
from django.utils import timezone

from ..models import DeviceToken

logger = logging.getLogger(__name__)


def _fcm_legacy_send(token, *, title, body, data):
    server_key = getattr(settings, "FCM_SERVER_KEY", "") or ""
    if not server_key:
        return False, "FCM is not configured"

    payload = {
        "to": token,
        "notification": {"title": title, "body": body},
        "data": {key: str(value) for key, value in data.items()},
    }
    response = httpx.post(
        "https://fcm.googleapis.com/fcm/send",
        headers={
            "Authorization": f"key={server_key}",
            "Content-Type": "application/json",
        },
        json=payload,
        timeout=10,
    )
    if response.status_code >= 400:
        return False, response.text[:255]

    body_json = response.json()
    if body_json.get("failure"):
        results = body_json.get("results") or []
        error = results[0].get("error") if results else "Unknown FCM error"
        return False, str(error)[:255]
    return True, ""


def _fcm_v1_send(token, *, title, body, data):
    credentials_path = getattr(settings, "FIREBASE_CREDENTIALS_PATH", "") or ""
    if not credentials_path:
        return False, "Firebase credentials are not configured"
    try:
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account
    except ImportError:
        return False, "google-auth is required for Firebase HTTP v1"

    try:
        with open(credentials_path, encoding="utf-8") as handle:
            info = json.load(handle)
        project_id = info.get("project_id")
        if not project_id:
            return False, "Firebase project_id missing"
        credentials = service_account.Credentials.from_service_account_file(
            credentials_path,
            scopes=["https://www.googleapis.com/auth/firebase.messaging"],
        )
        credentials.refresh(Request())
        message = {
            "message": {
                "token": token,
                "notification": {"title": title, "body": body},
                "data": {key: str(value) for key, value in data.items()},
            }
        }
        response = httpx.post(
            f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send",
            headers={
                "Authorization": f"Bearer {credentials.token}",
                "Content-Type": "application/json",
            },
            json=message,
            timeout=10,
        )
        if response.status_code >= 400:
            return False, response.text[:255]
        return True, ""
    except OSError as exc:
        return False, str(exc)[:255]


def send_push_to_token(token, *, title, body, data):
    send = _fcm_v1_send if getattr(settings, "FIREBASE_CREDENTIALS_PATH", "") else _fcm_legacy_send
    try:
        ok, error = send(token, title=title, body=body, data=data)
    except (httpx.HTTPError, ValueError) as exc:
        # One unreachable device must not abort the whole fan-out.
        logger.warning("push send failed: %s", type(exc).__name__)
        return False, type(exc).__name__
    if not ok and error.endswith("not configured"):
        logger.error("push disabled: %s", error)
    return ok, error


def send_push_to_user(user_id, *, title, body, data):
    tokens = list(
        DeviceToken.objects.filter(user_id=user_id, is_active=True).values_list("token", flat=True)
    )
    if not tokens:
        return False, "No active device tokens"
    last_error = ""
    sent = False
    for token in tokens:
        ok, error = send_push_to_token(token, title=title, body=body, data=data)
        if ok:
            sent = True
        else:
            last_error = error or last_error
            # Only FCM's "this device is gone" codes retire a token (not any text with "invalid").
            if error and any(
                marker in error
                for marker in ("NotRegistered", "InvalidRegistration", "UNREGISTERED")
            ):
                logger.info("device token retired for user_id=%s", user_id)
                DeviceToken.objects.filter(token=token).update(
                    is_active=False, updated_at=timezone.now()
                )
    return sent, last_error
