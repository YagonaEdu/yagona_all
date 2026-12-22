"""Second step (2FA) and session control for platform admins."""

from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from audit.models import record_platform
from core.permissions import IsPlatformAdmin

from . import two_factor
from .models import TwoFactor
from .throttles import SensitiveThrottle
from .views import _refresh_from_request


def _current_jti(request):
    raw, _from_cookie = _refresh_from_request(request)
    if not raw:
        return None
    try:
        token = RefreshToken(raw)
    except TokenError:
        return None
    return token["jti"] if str(token.get("user_id")) == str(request.user.pk) else None


def _revoke_others(user, keep_jti):
    """Blacklist the user's other refresh tokens; their access tokens die within 15 minutes."""
    others = OutstandingToken.objects.filter(
        user=user, expires_at__gt=timezone.now(), blacklistedtoken__isnull=True
    ).exclude(jti=keep_jti)
    revoked = 0
    for token in others:
        _, created = BlacklistedToken.objects.get_or_create(token=token)
        revoked += created
    return revoked


class PasswordSerializer(serializers.Serializer):
    password = serializers.CharField(trim_whitespace=False)


class CodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=32)


class PasswordCodeSerializer(PasswordSerializer, CodeSerializer):
    pass


class _SecurityView(APIView):
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = None

    def get_throttles(self):
        return [SensitiveThrottle()] if self.request.method == "POST" else super().get_throttles()

    def _data(self, request):
        """Validated body; the password, when asked for, must be the admin's own."""
        serializer = self.serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        if "password" in data and not request.user.check_password(data["password"]):
            raise ValidationError({"password": "Пароль неверен."})
        return data


class TwoFactorView(_SecurityView):
    @extend_schema(responses=None)
    def get(self, request):
        device = TwoFactor.objects.filter(user=request.user, confirmed_at__isnull=False).first()
        return Response(
            {
                "enabled": device is not None,
                "enabled_at": device.confirmed_at if device else None,
                "recovery_left": len(device.recovery_hashes) if device else 0,
            }
        )


class TwoFactorSetupView(_SecurityView):
    """Start: a new secret for the authenticator app. Nothing changes until it is confirmed."""

    serializer_class = PasswordSerializer

    @extend_schema(request=PasswordSerializer, responses=None)
    def post(self, request):
        self._data(request)
        if two_factor.is_enabled(request.user):
            raise ValidationError({"detail": "Двухфакторный вход уже включён."})
        secret = two_factor.new_secret()
        TwoFactor.objects.update_or_create(
            user=request.user,
            defaults={
                "secret": secret,
                "confirmed_at": None,
                "last_step": 0,
                "recovery_hashes": [],
                "failed_attempts": 0,
                "locked_until": None,
            },
        )
        return Response(
            {"secret": secret, "uri": two_factor.provisioning_uri(request.user, secret)}
        )


class TwoFactorConfirmView(_SecurityView):
    serializer_class = CodeSerializer

    @extend_schema(request=CodeSerializer, responses=None)
    def post(self, request):
        data = self._data(request)
        two_factor.verify(request.user, data["code"], confirmed=False)
        codes, hashes = two_factor.new_recovery_codes()
        TwoFactor.objects.filter(user=request.user).update(
            confirmed_at=timezone.now(), recovery_hashes=hashes
        )
        # Sessions opened with the password alone do not outlive the switch.
        _revoke_others(request.user, _current_jti(request))
        record_platform(actor=request.user, action="auth.2fa_on", request=request)
        return Response({"recovery_codes": codes})


class TwoFactorRecoveryView(_SecurityView):
    """New one-time codes; the old ones stop working."""

    serializer_class = PasswordCodeSerializer

    @extend_schema(request=PasswordCodeSerializer, responses=None)
    def post(self, request):
        data = self._data(request)
        two_factor.verify(request.user, data["code"])
        codes, hashes = two_factor.new_recovery_codes()
        TwoFactor.objects.filter(user=request.user).update(recovery_hashes=hashes)
        record_platform(actor=request.user, action="auth.2fa_codes", request=request)
        return Response({"recovery_codes": codes})


class TwoFactorDisableView(_SecurityView):
    serializer_class = PasswordCodeSerializer

    @extend_schema(request=PasswordCodeSerializer, responses=None)
    def post(self, request):
        data = self._data(request)
        two_factor.verify(request.user, data["code"])
        TwoFactor.objects.filter(user=request.user).delete()
        record_platform(actor=request.user, action="auth.2fa_off", request=request)
        return Response({"enabled": False})


class LogoutOthersView(_SecurityView):
    @extend_schema(request=None, responses=None)
    def post(self, request):
        keep = _current_jti(request)
        if keep is None:
            raise ValidationError({"detail": "Не удалось определить текущий сеанс. Войдите заново."})
        revoked = _revoke_others(request.user, keep)
        record_platform(
            actor=request.user,
            action="auth.logout_others",
            request=request,
            changes={"sessions": revoked},
        )
        return Response({"revoked": revoked})
