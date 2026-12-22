"""Brute-force limits for sign-in: per client IP and per typed login (phone or email)."""
import re

from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle

from .models import normalize_phone


class LoginIPThrottle(SimpleRateThrottle):
    scope = "login"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class SensitiveThrottle(UserRateThrottle):
    """Password change and profile edits: a stolen session cannot be used to hammer them."""

    scope = "sensitive"

    def get_rate(self):
        # Falls back to 5/min if a settings module does not list the scope.
        return self.THROTTLE_RATES.get(self.scope) or "5/min"


class LoginIdentifierThrottle(SimpleRateThrottle):
    """Slows guessing one account's password from one IP.

    Keyed by identifier AND client IP, so a stranger cannot lock the real owner out by
    failing sign-ins for their login from another address (the per-IP throttle still applies).
    """

    scope = "login_identifier"

    def get_cache_key(self, request, view):
        raw = str(request.data.get("identifier") or "").strip().lower()
        if not raw:
            return None
        if "@" in raw:
            ident = re.sub(r"\s+", "", raw)
        else:
            # Sign-in also matches a phone by its last 9 digits, so +998901234567 and
            # +7901234567 reach the same account: count them in one bucket.
            digits = re.sub(r"\D", "", normalize_phone(raw) or raw)
            ident = digits[-9:] if len(digits) >= 9 else re.sub(r"\s+", "", raw)
        return self.cache_format % {"scope": self.scope, "ident": f"{ident}:{self.get_ident(request)}"}


class RefreshIPThrottle(SimpleRateThrottle):
    scope = "token_refresh"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}
