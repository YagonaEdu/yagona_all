"""Second sign-in step for platform admins: TOTP codes (RFC 6238) and one-time recovery codes."""

import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import timedelta
from urllib.parse import quote, urlencode

from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.exceptions import APIException

from .models import TwoFactor

STEP_SECONDS = 30
DIGITS = 6
WINDOW = 1  # one step either way: phone clocks drift
RECOVERY_COUNT = 8
MAX_FAILURES = 5
LOCK_MINUTES = 15
ISSUER = "Yagona"


class OTPRequired(APIException):
    """The password was right; the client must now send `otp`."""

    status_code = 400
    default_code = "otp_required"
    default_detail = "Введите код из приложения-аутентификатора."


class OTPInvalid(APIException):
    status_code = 400
    default_code = "otp_invalid"
    default_detail = "Неверный код. Проверьте время на телефоне и попробуйте ещё раз."


class OTPLocked(APIException):
    status_code = 429
    default_code = "otp_locked"
    default_detail = f"Слишком много неверных кодов. Попробуйте через {LOCK_MINUTES} минут."


def new_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode()


def code_at(secret, step):
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(number % 10**DIGITS).zfill(DIGITS)


def current_step():
    return int(time.time()) // STEP_SECONDS


def provisioning_uri(user, secret):
    label = quote(f"{ISSUER}:{user.email or user.phone}")
    params = urlencode({"secret": secret, "issuer": ISSUER, "digits": DIGITS, "period": 30})
    return f"otpauth://totp/{label}?{params}"


def _clean(code):
    return "".join(ch for ch in str(code or "") if ch.isalnum()).upper()


def _recovery_hash(code):
    return salted_hmac("users.two_factor.recovery", _clean(code), algorithm="sha256").hexdigest()


def new_recovery_codes():
    """(codes to show once, hashes to store)."""
    raw = [secrets.token_hex(5).upper() for _ in range(RECOVERY_COUNT)]
    codes = [f"{code[:5]}-{code[5:]}" for code in raw]
    return codes, [_recovery_hash(code) for code in codes]


def _matching_step(device, code):
    now = current_step()
    for step in range(now - WINDOW, now + WINDOW + 1):
        if step > device.last_step and constant_time_compare(code_at(device.secret, step), code):
            return step
    return None


def is_enabled(user):
    return TwoFactor.objects.filter(user=user, confirmed_at__isnull=False).exists()


def verify(user, code, *, confirmed=True):
    """Check a code and spend it. Raises OTPInvalid / OTPLocked; returns "totp" or "recovery".

    The counters are committed before raising, so failed guesses are never rolled back.
    """
    cleaned = _clean(code)
    with transaction.atomic():
        device = (
            TwoFactor.objects.select_for_update()
            .filter(user=user, confirmed_at__isnull=not confirmed)
            .first()
        )
        if device is None:
            error, method = OTPInvalid(), None
        elif device.locked_until and device.locked_until > timezone.now():
            error, method = OTPLocked(), None
        else:
            error, method = _spend(device, cleaned, confirmed)
    if error:
        raise error
    return method


def _spend(device, code, confirmed):
    method = None
    step = _matching_step(device, code) if len(code) == DIGITS and code.isdigit() else None
    if step is not None:
        device.last_step, method = step, "totp"
    elif confirmed and code:
        used = _recovery_hash(code)
        if used in device.recovery_hashes:
            device.recovery_hashes = [item for item in device.recovery_hashes if item != used]
            method = "recovery"
    error = None
    if method:
        device.failed_attempts, device.locked_until = 0, None
    else:
        device.failed_attempts += 1
        error = OTPInvalid()
        if device.failed_attempts >= MAX_FAILURES:
            device.failed_attempts = 0
            device.locked_until = timezone.now() + timedelta(minutes=LOCK_MINUTES)
            error = OTPLocked()
    device.save()
    return error, method


def check_sign_in(user, code):
    """Called after the password was accepted, by every way to sign in (API and Django admin)."""
    if not is_enabled(user):
        return None
    if not _clean(code):
        raise OTPRequired()
    return verify(user, code)
