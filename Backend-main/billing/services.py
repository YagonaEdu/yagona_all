from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from attendance.models import Attendance
from audit.models import record_audit

from .models import (
    Invoice,
    InvoiceCounter,
    LessonCreditLedger,
    Payment,
    StudentSubscription,
)


@transaction.atomic
def create_subscription(
    *,
    tenant,
    student,
    plan,
    starts_on,
    total_lessons=None,
    status=StudentSubscription.Status.ACTIVE,
):
    if student.tenant_id != tenant.id or plan.tenant_id != tenant.id:
        raise ValidationError("Student and plan must belong to the active tenant.")
    lessons = total_lessons if total_lessons is not None else plan.lesson_limit
    subscription = StudentSubscription.objects.create(
        tenant=tenant,
        student=student,
        plan=plan,
        starts_on=starts_on,
        ends_on=starts_on + timedelta(days=plan.duration_days),
        total_lessons=lessons,
        status=status,
    )
    if lessons:
        LessonCreditLedger.objects.create(
            tenant=tenant,
            subscription=subscription,
            kind=LessonCreditLedger.Kind.PURCHASE,
            amount=lessons,
            source_key=f"subscription:{subscription.id}:purchase",
        )
    return subscription


def subscription_balance(subscription):
    return subscription.credit_entries.aggregate(total=Sum("amount"))["total"] or 0


@transaction.atomic
def sync_attendance_credit(*, attendance, actor):
    consumes_credit = attendance.status in {
        Attendance.Status.PRESENT,
        Attendance.Status.ABSENT,
        Attendance.Status.LATE,
    }
    # Serialise marks of this attendance row. (PostgreSQL rejects FOR UPDATE with an aggregate,
    # so the lock goes on the attendance row and the ledger is summed without one.)
    Attendance.objects.select_for_update().filter(pk=attendance.pk).first()
    existing = LessonCreditLedger.objects.filter(attendance=attendance)
    current = existing.aggregate(total=Sum("amount"))["total"] or 0
    desired = -1 if consumes_credit else 0
    delta = desired - current
    if delta == 0:
        return None

    subscription = existing.first().subscription if existing.exists() else None
    if subscription is None:
        lesson_date = timezone.localtime(attendance.lesson.starts_at).date()
        subscription = (
            StudentSubscription.objects.filter(
                tenant=attendance.tenant,
                student=attendance.student,
                status=StudentSubscription.Status.ACTIVE,
                starts_on__lte=lesson_date,
                ends_on__gte=lesson_date,
                total_lessons__isnull=False,
            )
            .order_by("ends_on")
            .first()
        )
        if subscription is None:
            return None
        # Two lessons marked at once must not both spend the last credit.
        subscription = StudentSubscription.objects.select_for_update().get(pk=subscription.pk)
        if subscription_balance(subscription) <= 0:
            return None
    sequence = existing.count() + 1
    return LessonCreditLedger.objects.create(
        tenant=attendance.tenant,
        subscription=subscription,
        attendance=attendance,
        kind=(
            LessonCreditLedger.Kind.ATTENDANCE_DEBIT
            if delta < 0
            else LessonCreditLedger.Kind.REVERSAL
        ),
        amount=delta,
        source_key=f"attendance:{attendance.id}:{sequence}",
        note=f"Attendance status: {attendance.status}",
    )


@transaction.atomic
def create_invoice(*, tenant, student, amount, due_at, subscription=None, description=""):
    if student.tenant_id != tenant.id or (subscription and subscription.tenant_id != tenant.id):
        raise ValidationError("Invoice relations must belong to the active tenant.")
    year = timezone.localdate().year
    counter, _ = InvoiceCounter.objects.select_for_update().get_or_create(tenant=tenant, year=year)
    counter.value += 1
    counter.save(update_fields=["value", "updated_at"])
    return Invoice.objects.create(
        tenant=tenant,
        number=f"INV-{year}-{counter.value:06d}",
        student=student,
        subscription=subscription,
        amount=amount,
        currency=tenant.currency,
        due_at=due_at,
        description=description,
    )


def recalculate_invoice(invoice):
    paid = invoice.payments.filter(status=Payment.Status.SUCCEEDED).aggregate(total=Sum("amount"))[
        "total"
    ] or Decimal("0")
    invoice.paid_amount = paid
    if paid >= invoice.amount:
        invoice.status = Invoice.Status.PAID
    elif paid > 0:
        invoice.status = Invoice.Status.PARTIALLY_PAID
    elif invoice.status not in {Invoice.Status.DRAFT, Invoice.Status.VOID}:
        invoice.status = Invoice.Status.ISSUED
    invoice.save(update_fields=["paid_amount", "status", "updated_at"])
    return invoice


@transaction.atomic
def record_payment(
    *, tenant, invoice, amount, method, idempotency_key, paid_at, actor, note="", request=None
):
    invoice = Invoice.objects.select_for_update().get(pk=invoice.pk, tenant=tenant)
    existing = Payment.objects.filter(tenant=tenant, idempotency_key=idempotency_key).first()
    if existing:
        if (
            existing.invoice_id != invoice.id
            or existing.amount != amount
            or existing.method != method
        ):
            raise ValidationError(
                {"idempotency_key": "This key was already used for another payment."}
            )
        return existing
    if invoice.status in {Invoice.Status.VOID, Invoice.Status.PAID}:
        raise ValidationError({"invoice": "Invoice cannot accept payments."})
    if amount > invoice.balance:
        raise ValidationError({"amount": "Payment exceeds invoice balance."})
    try:
        with transaction.atomic():
            payment = Payment.objects.create(
                tenant=tenant,
                invoice=invoice,
                amount=amount,
                method=method,
                idempotency_key=idempotency_key,
                paid_at=paid_at,
                note=note,
            )
    except IntegrityError:
        # The same key was just used on another invoice by a parallel request.
        raise ValidationError(
            {"idempotency_key": "This key was already used for another payment."}
        ) from None
    recalculate_invoice(invoice)
    record_audit(
        tenant=tenant,
        actor=actor,
        action="payment.recorded",
        instance=payment,
        changes={"invoice_id": str(invoice.id), "amount": str(amount)},
        request=request,
    )
    return payment
