from decimal import Decimal

from django.conf import settings
from django.db import models

from core.models import TimeStampedModel, UUIDModel


class PlatformPlan(UUIDModel, TimeStampedModel):
    class BillingCycle(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        YEARLY = "yearly", "Yearly"

    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=120)
    description = models.CharField(max_length=255, blank=True, default="")
    default_monthly_price = models.DecimalField(
        max_digits=14, decimal_places=2, default=Decimal("0")
    )
    default_billing_cycle = models.CharField(
        max_length=20, choices=BillingCycle.choices, default=BillingCycle.YEARLY
    )
    duration_days = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Если задано — срок лицензии при подключении (иначе по циклу оплаты).",
    )
    is_trial = models.BooleanField(default=False)
    includes_crm = models.BooleanField(default=True)
    includes_app = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    sort_order = models.PositiveIntegerField(default=100)

    class Meta:
        ordering = ["sort_order", "name"]

    def __str__(self):
        return self.name


class Tenant(UUIDModel, TimeStampedModel):
    class Plan(models.TextChoices):
        TRIAL = "trial", "Trial"
        START = "start", "Start"
        BUSINESS = "business", "Business"

    class BillingCycle(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        YEARLY = "yearly", "Yearly"

    name = models.CharField(max_length=200)
    slug = models.SlugField(max_length=80, unique=True)
    short_name = models.CharField(max_length=80, blank=True, default="")
    description = models.TextField(blank=True, default="")
    timezone = models.CharField(max_length=64, default="Asia/Tashkent")
    currency = models.CharField(max_length=3, default="UZS")
    language = models.CharField(max_length=10, default="ru")
    is_active = models.BooleanField(default=True)
    plan = models.CharField(max_length=40, default=Plan.BUSINESS, db_index=True)
    billing_cycle = models.CharField(
        max_length=20, choices=BillingCycle.choices, default=BillingCycle.YEARLY
    )
    monthly_price = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    licensed_from = models.DateField(null=True, blank=True)
    licensed_until = models.DateField(null=True, blank=True)
    includes_crm = models.BooleanField(default=True)
    includes_app = models.BooleanField(default=True)

    # AI access, set by the platform admin. A new centre gets a sane cap; empty = no cap.
    ai_enabled = models.BooleanField(default=True, db_default=True)
    ai_monthly_token_limit = models.PositiveIntegerField(
        null=True, blank=True, default=2_000_000
    )
    ai_monthly_request_limit = models.PositiveIntegerField(
        null=True, blank=True, default=3000
    )

    # Branding
    logo = models.FileField(upload_to="tenants/logos/", blank=True, null=True)
    primary_color = models.CharField(max_length=7, blank=True, default="#2563eb")
    secondary_color = models.CharField(max_length=7, blank=True, default="#0d9488")

    # Legal entity / onboarding
    legal_name = models.CharField(max_length=255, blank=True, default="")
    legal_address = models.CharField(max_length=500, blank=True, default="")
    city = models.CharField(max_length=120, blank=True, default="")
    contact_phone = models.CharField(max_length=32, blank=True, default="")
    contact_phone_secondary = models.CharField(max_length=32, blank=True, default="")
    contact_email = models.EmailField(blank=True, default="")
    telegram = models.CharField(max_length=120, blank=True, default="")
    website = models.CharField(max_length=255, blank=True, default="")
    stir = models.CharField(max_length=20, blank=True, default="", help_text="ИНН / STIR")
    director_name = models.CharField(max_length=200, blank=True, default="")
    contract_number = models.CharField(max_length=80, blank=True, default="")
    contract_signed_on = models.DateField(null=True, blank=True)
    notes = models.TextField(blank=True, default="")

    # Education / finance / notification preferences for the center
    center_settings = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    @property
    def license_status(self):
        from tenants.entitlements import resolve_tenant_license_status

        return resolve_tenant_license_status(self)


def tenant_document_path(instance, filename):
    return f"tenants/{instance.tenant_id}/documents/{filename}"


class TenantDocument(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        CONTRACT = "contract", "Договор"
        LICENSE = "license", "Лицензия"
        PASSPORT = "passport", "Паспорт / доверенность"
        OTHER = "other", "Другое"

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="documents")
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.OTHER)
    title = models.CharField(max_length=200, blank=True, default="")
    file = models.FileField(upload_to=tenant_document_path)
    original_name = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.title or self.original_name or str(self.id)


class Membership(UUIDModel, TimeStampedModel):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        ADMIN = "admin", "Admin"
        TEACHER = "teacher", "Teacher"
        ACCOUNTANT = "accountant", "Accountant"
        STUDENT = "student", "Student"
        PARENT = "parent", "Parent"

    class PaymentType(models.TextChoices):
        FIXED = "fixed", "Fixed salary"
        PER_LESSON = "per_lesson", "Per lesson"
        HOURLY = "hourly", "Hourly"

    tenant = models.ForeignKey(Tenant, on_delete=models.CASCADE, related_name="memberships")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships"
    )
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    position = models.CharField(max_length=150, blank=True, default="")
    hired_on = models.DateField(null=True, blank=True)
    payment_type = models.CharField(
        max_length=20, choices=PaymentType.choices, blank=True, default=""
    )
    salary_rate = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    salary_paid_month = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    last_payout_at = models.DateTimeField(null=True, blank=True)
    last_payout_amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)

    class Meta:
        ordering = ["tenant__name", "role"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "user"], name="tenants_unique_membership")
        ]

    def __str__(self):
        return f"{self.user} - {self.tenant} ({self.role})"


# Learners and their families: not staff, never counted or listed as staff.
NON_STAFF_ROLES = (Membership.Role.STUDENT, Membership.Role.PARENT)


class SalaryRecord(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        PAID = "paid", "Paid"
        UNPAID = "unpaid", "Unpaid"

    # Salary history outlives a removed centre or staff member.
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="salary_records")
    membership = models.ForeignKey(
        Membership, on_delete=models.PROTECT, related_name="salary_records"
    )
    period = models.DateField(help_text="First day of salary month")
    accrued_amount = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    paid_amount = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    paid_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.UNPAID, db_index=True
    )
    notes = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        ordering = ["-period", "membership_id"]
        constraints = [
            models.UniqueConstraint(
                fields=["membership", "period"],
                name="tenants_unique_salary_period",
            )
        ]

    def __str__(self):
        return f"{self.membership_id} · {self.period:%Y-%m}"
