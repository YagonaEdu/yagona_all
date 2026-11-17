"""Brute-force limits for sign-in: per client IP and per typed login (phone or email)."""
import re

from rest_framework.throttling import SimpleRateThrottle

from .models import normalize_phone


class LoginIPThrottle(SimpleRateThrottle):
    scope = "login"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class LoginIdentifierThrottle(SimpleRateThrottle):
    """Slows guessing one account's password from many IPs."""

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
        return self.cache_format % {"scope": self.scope, "ident": ident}


class RefreshIPThrottle(SimpleRateThrottle):
    scope = "token_refresh"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}
