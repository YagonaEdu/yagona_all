import hashlib
import hmac
import time

from django.conf import settings

# A delivery older (or newer) than this is a replay or a broken clock: rejected.
SIGNATURE_TOLERANCE_SECONDS = 300


def webhook_signing_key(tenant_id, provider_name):
    """Per-centre, per-provider key derived from PAYMENT_WEBHOOK_SECRET. The master secret never
    leaves the server, and a leaked key opens one centre's webhook, not every centre's."""
    configured = settings.PAYMENT_WEBHOOK_SECRET
    if not configured:
        return None
    message = f"{provider_name}:{tenant_id}".encode()
    return hmac.new(configured.encode(), message, hashlib.sha256).hexdigest()


def sign_webhook(key, timestamp, body):
    """Value of X-Webhook-Signature: ``t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">``."""
    digest = hmac.new(key.encode(), f"{timestamp}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={timestamp},v1={digest}"


def _parse_signature(header):
    parts = dict(item.split("=", 1) for item in header.split(",") if "=" in item)
    try:
        return int(parts["t"]), parts["v1"]
    except (KeyError, ValueError):
        return None, None


class SandboxPaymentProvider:
    def __init__(self, name):
        self.name = name

    def verify(self, headers, body, tenant_id, now=None):
        """The body itself is signed, so a captured request cannot be replayed with other data."""
        key = webhook_signing_key(tenant_id, self.name)
        timestamp, supplied = _parse_signature(headers.get("X-Webhook-Signature", ""))
        if not key or timestamp is None:
            return False
        now = time.time() if now is None else now
        if abs(now - timestamp) > SIGNATURE_TOLERANCE_SECONDS:
            return False
        expected = sign_webhook(key, timestamp, body).split("v1=", 1)[1]
        return hmac.compare_digest(expected, supplied)


def get_provider(name):
    if name not in {"click", "payme"}:
        raise ValueError("Unsupported provider")
    return SandboxPaymentProvider(name)
