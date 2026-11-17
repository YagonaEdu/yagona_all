from django.conf import settings
from django.db import models

from core.models import TenantModel
from users.models import normalize_phone


class LeadStage(TenantModel):
    name = models.CharField(max_length=100)
    position = models.PositiveSmallIntegerField(default=0)
    is_won = models.BooleanField(default=False)
    is_lost = models.BooleanField(default=False)

    class Meta:
        ordering = ["position", "name"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "name"], name="crm_unique_stage_name"),
            models.UniqueConstraint(
                fields=["tenant", "position"], name="crm_unique_stage_position"
            ),
        ]

    def __str__(self):
        return self.name


class Tag(TenantModel):
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=7, default="#64748B")

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["tenant", "name"], name="crm_unique_tag")]

    def __str__(self):
        return self.name


class Lead(TenantModel):
    class Source(models.TextChoices):
        MANUAL = "manual", "Manual"
        TELEGRAM = "telegram", "Telegram"
        INSTAGRAM = "instagram", "Instagram"
        WEBSITE = "website", "Website"
        OTHER = "other", "Other"

    full_name = models.CharField(max_length=200)
    phone = models.CharField(max_length=20, blank=True)
    email = models.EmailField(blank=True)
    source = models.CharField(max_length=20, choices=Source.choices, default=Source.MANUAL)
    source_details = models.CharField(max_length=255, blank=True)
    stage = models.ForeignKey(LeadStage, on_delete=models.PROTECT, related_name="leads")
    assigned_to = models.ForeignKey(
        "tenants.Membership",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_leads",
    )
    tags = models.ManyToManyField(Tag, blank=True, related_name="leads")
    notes = models.TextField(blank=True)
    next_follow_up_at = models.DateTimeField(null=True, blank=True)
    lost_reason = models.CharField(max_length=255, blank=True)
    converted_student = models.OneToOneField(
        "students.Student",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="source_lead",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "stage", "created_at"])]

    def save(self, *args, **kwargs):
        self.phone = normalize_phone(self.phone) or ""
        self.email = self.email.lower() if self.email else ""
        super().save(*args, **kwargs)

    def __str__(self):
        return self.full_name


class LeadActivity(TenantModel):
    class Kind(models.TextChoices):
        CALL = "call", "Call"
        MESSAGE = "message", "Message"
        NOTE = "note", "Note"
        STAGE_CHANGE = "stage_change", "Stage change"

    lead = models.ForeignKey(Lead, on_delete=models.CASCADE, related_name="activities")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    content = models.TextField()
    occurred_at = models.DateTimeField()
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["-occurred_at", "-created_at"]
