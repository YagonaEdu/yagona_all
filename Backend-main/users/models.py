import re
import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models import Q
from django.utils import timezone


def user_photo_path(instance, filename):
    # Random folder: the stored name must not be guessable from the user id.
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "jpg").lower()
    return f"users/{instance.id}/{uuid.uuid4().hex}.{ext}"


def normalize_phone(value):
    if not value:
        return None
    value = re.sub(r"[^0-9+]", "", value.strip())
    if value.startswith("00"):
        value = "+" + value[2:]
    elif not value.startswith("+"):
        # «(90) 555-77-03» is an Uzbek mobile written without the country code.
        value = ("+998" if len(value) == 9 else "+") + value
    return value


def is_plausible_phone(value):
    """A real phone number: 9–15 digits once normalised (E.164 allows at most 15)."""
    normalized = normalize_phone(value)
    digits = re.sub(r"\D", "", normalized or "")
    return 9 <= len(digits) <= 15


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email=None, phone=None, password=None, **extra_fields):
        email = self.normalize_email(email).lower() if email else None
        phone = normalize_phone(phone)
        if not email and not phone:
            raise ValueError("Email or phone is required.")
        user = self.model(email=email, phone=phone, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)
        return self.create_user(email=email, password=password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, null=True, blank=True)
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    first_name = models.CharField(max_length=150, blank=True)
    last_name = models.CharField(max_length=150, blank=True)
    is_staff = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    date_joined = models.DateTimeField(default=timezone.now)
    # Shown instead of initials: an uploaded photo wins over a preset avatar key.
    photo = models.FileField(upload_to=user_photo_path, max_length=300, null=True, blank=True)
    avatar = models.CharField(max_length=32, blank=True, default="")

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        ordering = ["email", "phone"]
        constraints = [
            models.CheckConstraint(
                condition=Q(email__isnull=False) | Q(phone__isnull=False),
                name="users_user_has_identifier",
            )
        ]

    def save(self, *args, **kwargs):
        self.email = self.email.lower() if self.email else None
        self.phone = normalize_phone(self.phone)
        super().save(*args, **kwargs)

    def get_full_name(self):
        return f"{self.first_name} {self.last_name}".strip()

    def __str__(self):
        return self.get_full_name() or self.email or self.phone or str(self.id)
