from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TenantModel, UUIDModel


class NotificationContact(TenantModel):
    class Kind(models.TextChoices):
        TELEGRAM = "telegram", "Telegram"

    student = models.ForeignKey(
        "students.Student",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="notification_contacts",
    )
    guardian = models.ForeignKey(
        "students.Guardian",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="notification_contacts",
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.TELEGRAM)
    address = models.CharField(max_length=150)
    is_verified = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    verified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "kind", "address"], name="notifications_unique_contact"
            ),
            models.CheckConstraint(
                condition=(
                    Q(student__isnull=False, guardian__isnull=True)
                    | Q(student__isnull=True, guardian__isnull=False)
                ),
                name="notifications_contact_one_target",
            ),
        ]


class NotificationTemplate(TenantModel):
    key = models.SlugField(max_length=80)
    body = models.TextField()
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["key"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "key"], name="notifications_unique_template")
        ]


class NotificationOutbox(TenantModel):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        PROCESSING = "processing", "Processing"
        SENT = "sent", "Sent"
        FAILED = "failed", "Failed"
        CANCELLED = "cancelled", "Cancelled"

    contact = models.ForeignKey(
        NotificationContact, on_delete=models.PROTECT, related_name="messages"
    )
    template = models.ForeignKey(
        NotificationTemplate,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="messages",
    )
    rendered_body = models.TextField()
    payload = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    attempts = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "status", "next_attempt_at"])]


class CenterNotification(TenantModel):
    class Category(models.TextChoices):
        ANNOUNCEMENT = "announcement", "Announcement"
        PAYMENT = "payment", "Payment"
        ATTENDANCE = "attendance", "Attendance"
        CRM = "crm", "CRM"
        SCHEDULE = "schedule", "Schedule"
        STUDENTS = "students", "Students"
        STAFF = "staff", "Staff"
        SYSTEM = "system", "System"

    class Priority(models.TextChoices):
        NORMAL = "normal", "Normal"
        IMPORTANT = "important", "Important"
        CRITICAL = "critical", "Critical"

    class RecipientType(models.TextChoices):
        STUDENT = "student", "Student"
        STUDENTS = "students", "Students"
        GROUP = "group", "Group"
        COURSE = "course", "Course"
        ALL_STUDENTS = "all_students", "All students"

    title = models.CharField(max_length=200)
    message = models.TextField()
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.ANNOUNCEMENT, db_index=True
    )
    priority = models.CharField(
        max_length=20, choices=Priority.choices, default=Priority.NORMAL, db_index=True
    )
    recipient_type = models.CharField(max_length=20, choices=RecipientType.choices, db_index=True)
    send_push = models.BooleanField(default=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="sent_center_notifications",
    )
    group = models.ForeignKey(
        "academics.Group",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="center_notifications",
    )
    course = models.ForeignKey(
        "academics.Course",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="center_notifications",
    )
    recipients_count = models.PositiveIntegerField(default=0)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "created_at"])]


class CenterNotificationRecipient(TenantModel):
    notification = models.ForeignKey(
        CenterNotification, on_delete=models.CASCADE, related_name="recipients"
    )
    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="notification_recipients"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="center_notification_recipients",
    )
    read_at = models.DateTimeField(null=True, blank=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    push_sent_at = models.DateTimeField(null=True, blank=True)
    push_failed_at = models.DateTimeField(null=True, blank=True)
    push_error = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["notification", "student"],
                name="notifications_unique_center_recipient",
            )
        ]
        indexes = [
            models.Index(fields=["tenant", "user", "read_at"]),
            models.Index(fields=["notification", "read_at"]),
        ]


class DeviceToken(UUIDModel):
    class Platform(models.TextChoices):
        ANDROID = "android", "Android"
        IOS = "ios", "iOS"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="device_tokens",
    )
    token = models.CharField(max_length=512, unique=True)
    platform = models.CharField(max_length=20, choices=Platform.choices)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["user", "is_active"])]
