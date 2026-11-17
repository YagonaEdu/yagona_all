import logging
import re

from django.contrib.auth.backends import ModelBackend

from .models import User, normalize_phone

logger = logging.getLogger("users.auth")


class IdentifierBackend(ModelBackend):
    def authenticate(self, request, identifier=None, password=None, **kwargs):
        if not identifier or password is None:
            return None
        identifier = str(identifier).strip()
        user = self._find_user(identifier)
        if user is None or not self.user_can_authenticate(user):
            # Hash anyway so an unknown login takes as long as a wrong password (no enumeration).
            User().set_password(password)
            logger.info("login miss")
            return None
        if user.check_password(password):
            logger.info("login ok user_id=%s", user.pk)
            return user
        logger.info("login bad password user_id=%s", user.pk)
        return None

    def _find_user(self, identifier):
        """Exact email, then exact normalised phone; a looser "last 9 digits" match only when it
        points at exactly one account (never pick one of several at random)."""
        user = User.objects.filter(email__iexact=identifier).first()
        if user:
            return user
        phone = normalize_phone(identifier)
        if phone:
            user = User.objects.filter(phone=phone).first()
            if user:
                return user
        digits = re.sub(r"\D", "", identifier)
        if len(digits) >= 9:
            matches = list(User.objects.filter(phone__endswith=digits[-9:])[:2])
            if len(matches) == 1:
                return matches[0]
        return None
