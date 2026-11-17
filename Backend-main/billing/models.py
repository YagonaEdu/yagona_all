from decimal import Decimal

from django.db import models
from django.db.models import Q

from core.models import TenantModel


class SubscriptionPlan(TenantModel):
    class BillingType(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        LESSONS = "lessons", "Lesson package"

    name = models.CharField(max_length=150)
    billing_type = models.CharField(max_length=20, choices=BillingType.choices)
    price = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="UZS")
    lesson_limit = models.PositiveIntegerField(null=True, blank=True)
    duration_days = models.PositiveIntegerField(default=30)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "name"], name="billing_unique_plan"),
            models.CheckConstraint(
                condition=Q(price__gte=0), name="billing_plan_price_nonnegative"
            ),
        ]

    def __str__(self):
        return self.name


class StudentSubscription(TenantModel):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        EXPIRED = "expired", "Expired"
        CANCELLED = "cancelled", "Cancelled"

    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="subscriptions"
    )
    plan = models.ForeignKey(
        SubscriptionPlan, on_delete=models.PROTECT, related_name="subscriptions"
    )
    starts_on = models.DateField()
    ends_on = models.DateField()
    total_lessons = models.PositiveIntegerField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)

    class Meta:
        ordering = ["-starts_on"]
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_on__gte=models.F("starts_on")),
                name="billing_subscription_dates_valid",
            )
        ]


class LessonCreditLedger(TenantModel):
    # Money/audit history survives: a centre with records is deactivated, never deleted.
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.PROTECT)
    class Kind(models.TextChoices):
        PURCHASE = "purchase", "Purchase"
        ATTENDANCE_DEBIT = "attendance_debit", "Attendance debit"
        REVERSAL = "reversal", "Reversal"
        ADJUSTMENT = "adjustment", "Adjustment"

    subscription = models.ForeignKey(
        StudentSubscription, on_delete=models.PROTECT, related_name="credit_entries"
    )
    attendance = models.ForeignKey(
        "attendance.Attendance",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="credit_entries",
    )
    kind = models.CharField(max_length=30, choices=Kind.choices)
    amount = models.IntegerField()
    source_key = models.CharField(max_length=150)
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "source_key"], name="billing_unique_ledger_source"
            )
        ]


class InvoiceCounter(TenantModel):
    year = models.PositiveSmallIntegerField()
    value = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "year"], name="billing_unique_invoice_counter"
            )
        ]


class Invoice(TenantModel):
    # Money/audit history survives: a centre with records is deactivated, never deleted.
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.PROTECT)
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        ISSUED = "issued", "Issued"
        PARTIALLY_PAID = "partially_paid", "Partially paid"
        PAID = "paid", "Paid"
        VOID = "void", "Void"
        OVERDUE = "overdue", "Overdue"

    number = models.CharField(max_length=30)
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="invoices"
    )
    subscription = models.ForeignKey(
        StudentSubscription,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="invoices",
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    paid_amount = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    currency = models.CharField(max_length=3, default="UZS")
    due_at = models.DateTimeField()
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.ISSUED)
    description = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "number"], name="billing_unique_invoice_number"
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0), name="billing_invoice_amount_positive"
            ),
            models.CheckConstraint(
                condition=Q(paid_amount__gte=0), name="billing_paid_nonnegative"
            ),
        ]
        indexes = [models.Index(fields=["tenant", "status", "due_at"])]

    @property
    def balance(self):
        return self.amount - self.paid_amount

    def __str__(self):
        return self.number


class Payment(TenantModel):
    # Money/audit history survives: a centre with records is deactivated, never deleted.
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.PROTECT)
    class Method(models.TextChoices):
        CASH = "cash", "Cash"
        CARD = "card", "Card"
        BANK_TRANSFER = "bank_transfer", "Bank transfer"
        CLICK = "click", "Click"
        PAYME = "payme", "Payme"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        SUCCEEDED = "succeeded", "Succeeded"
        FAILED = "failed", "Failed"
        REFUNDED = "refunded", "Refunded"
        REVERSED = "reversed", "Reversed"

    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="payments")
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    method = models.CharField(max_length=30, choices=Method.choices)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SUCCEEDED)
    external_id = models.CharField(max_length=150, blank=True)
    idempotency_key = models.CharField(max_length=150)
    paid_at = models.DateTimeField()
    note = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-paid_at"]
        indexes = [models.Index(fields=["tenant", "status", "paid_at"])]
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "idempotency_key"], name="billing_unique_payment_key"
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0), name="billing_payment_amount_positive"
            ),
        ]


class PaymentEvent(TenantModel):
    # Money/audit history survives: a centre with records is deactivated, never deleted.
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.PROTECT)
    provider = models.CharField(max_length=30)
    external_id = models.CharField(max_length=150)
    payload = models.JSONField(default=dict)
    processed = models.BooleanField(default=False)
    error = models.TextField(blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "provider", "external_id"], name="billing_unique_provider_event"
            )
        ]
