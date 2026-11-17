import re

from django.contrib.auth import authenticate
from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.tokens import RefreshToken

from tenants.models import Membership

from .avatars import AVATAR_KEYS
from .models import User


class UserSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="get_full_name", read_only=True)
    photo_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "phone",
            "first_name",
            "last_name",
            "name",
            "avatar",
            "photo_url",
            "is_superuser",
        ]
        read_only_fields = ["id", "is_superuser", "avatar", "photo_url"]

    def get_photo_url(self, obj) -> str | None:
        from core.files import signed_file_url

        return signed_file_url(obj, "photo", request=self.context.get("request"))


class UserProfileUpdateSerializer(serializers.ModelSerializer):
    avatar = serializers.ChoiceField(
        choices=[("", "—"), *[(key, key) for key in AVATAR_KEYS]], required=False
    )
    # Needed only when the sign-in email or phone changes: a stolen access token alone must
    # not be enough to move the account to someone else's contacts.
    current_password = serializers.CharField(
        write_only=True, required=False, allow_blank=True, trim_whitespace=False
    )

    class Meta:
        model = User
        fields = ["first_name", "last_name", "email", "phone", "avatar", "current_password"]

    def validate(self, attrs):
        password = attrs.pop("current_password", "")
        user = self.instance
        changes_login = ("email" in attrs and (attrs["email"] or None) != user.email) or (
            "phone" in attrs and attrs["phone"] != user.phone
        )
        if changes_login and not user.check_password(password or ""):
            raise serializers.ValidationError(
                {"current_password": "Введите текущий пароль, чтобы сменить email или телефон."}
            )
        return attrs

    def validate_email(self, value):
        value = (value or "").strip().lower()
        if not value:
            return ""
        qs = User.objects.filter(email=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Этот email уже используется.")
        return value

    def validate_phone(self, value):
        from .models import normalize_phone

        value = normalize_phone(value) or None
        if not value:
            return None
        qs = User.objects.filter(phone=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Этот телефон уже используется.")
        return value


class TokenSerializer(serializers.Serializer):
    identifier = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        identifier = re.sub(r"\s+", "", attrs["identifier"].strip())
        user = authenticate(
            request=self.context.get("request"),
            identifier=identifier,
            password=attrs["password"],
        )
        if user is None:
            raise AuthenticationFailed("Неверный телефон, email или пароль.")
        refresh = RefreshToken.for_user(user)
        return {
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": UserSerializer(user).data,
        }


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()


class MembershipSerializer(serializers.ModelSerializer):
    tenant_id = serializers.UUIDField(source="tenant.id", read_only=True)
    tenant_name = serializers.CharField(source="tenant.name", read_only=True)
    tenant_slug = serializers.CharField(source="tenant.slug", read_only=True)

    class Meta:
        model = Membership
        fields = ["id", "tenant_id", "tenant_name", "tenant_slug", "role", "position"]
        read_only_fields = ["id", "tenant_id", "tenant_name", "tenant_slug", "role"]


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, min_length=8, trim_whitespace=False)

    def validate_current_password(self, value):
        user = self.context["request"].user
        if not user.check_password(value):
            raise serializers.ValidationError("Текущий пароль неверен.")
        return value

    def validate_new_password(self, value):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError as DjangoValidationError

        user = self.context["request"].user
        try:
            validate_password(value, user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def validate(self, attrs):
        if attrs.get("current_password") == attrs.get("new_password"):
            raise serializers.ValidationError(
                {"new_password": "Новый пароль должен отличаться от текущего."}
            )
        return attrs

    def save(self, **kwargs):
        from django.db import transaction
        from rest_framework_simplejwt.token_blacklist.models import (
            BlacklistedToken,
            OutstandingToken,
        )

        user = self.context["request"].user
        with transaction.atomic():
            user.set_password(self.validated_data["new_password"])
            user.save(update_fields=["password"])
            # Blacklist every outstanding refresh token for this user (all devices).
            # CHECK_REVOKE_TOKEN already rejects pre-change access tokens via hash_password.
            for outstanding in OutstandingToken.objects.filter(user_id=user.pk).iterator():
                BlacklistedToken.objects.get_or_create(token=outstanding)
        return user
