from datetime import timedelta
from decimal import Decimal

import pytest
from django.test import override_settings
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.services import enroll_student
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from billing.models import LessonCreditLedger, Payment, SubscriptionPlan
from billing.services import (
    create_invoice,
    create_subscription,
    record_payment,
    subscription_balance,
)
from notifications.models import NotificationContact, NotificationOutbox
from notifications.services import queue_notification
from notifications.tasks import deliver_notification
from scheduling.services import save_lesson
from students.models import Student


@pytest.mark.django_db
def test_attendance_credit_is_idempotent_and_reversible(
    tenant, owner, academic_setup, teacher_membership
):
    _, group, room = academic_setup
    student = Student.objects.create(tenant=tenant, full_name="Student", phone="998901234500")
    enroll_student(student=student, group=group, actor=owner)
    plan = SubscriptionPlan.objects.create(
        tenant=tenant,
        name="10 lessons",
        billing_type=SubscriptionPlan.BillingType.LESSONS,
        price=Decimal("1000000"),
        lesson_limit=10,
    )
    subscription = create_subscription(
        tenant=tenant,
        student=student,
        plan=plan,
        starts_on=timezone.localdate(),
    )
    starts = timezone.now() + timedelta(hours=1)
    lesson = save_lesson(
        tenant=tenant,
        actor=owner,
        group=group,
        teacher=teacher_membership,
        room=room,
        starts_at=starts,
        ends_at=starts + timedelta(hours=1),
    )
    entry = {"student": student, "status": Attendance.Status.PRESENT, "comment": ""}
    save_attendance_batch(lesson=lesson, entries=[entry], actor=owner)
    save_attendance_batch(lesson=lesson, entries=[entry], actor=owner)
    assert subscription_balance(subscription) == 9
    assert LessonCreditLedger.objects.filter(attendance__lesson=lesson).count() == 1
    save_attendance_batch(
        lesson=lesson,
        entries=[{"student": student, "status": Attendance.Status.EXCUSED, "comment": ""}],
        actor=owner,
    )
    assert subscription_balance(subscription) == 10
    assert LessonCreditLedger.objects.filter(attendance__lesson=lesson).count() == 2


@pytest.mark.django_db
def test_partial_payment_and_idempotency(tenant, owner):
    student = Student.objects.create(tenant=tenant, full_name="Student", phone="998901234501")
    invoice = create_invoice(
        tenant=tenant,
        student=student,
        amount=Decimal("100000"),
        due_at=timezone.now() + timedelta(days=7),
    )
    first = record_payment(
        tenant=tenant,
        invoice=invoice,
        amount=Decimal("40000"),
        method=Payment.Method.CASH,
        idempotency_key="pay-1",
        paid_at=timezone.now(),
        actor=owner,
    )
    repeated = record_payment(
        tenant=tenant,
        invoice=invoice,
        amount=Decimal("40000"),
        method=Payment.Method.CASH,
        idempotency_key="pay-1",
        paid_at=timezone.now(),
        actor=owner,
    )
    assert first.id == repeated.id
    with pytest.raises(ValidationError):
        record_payment(
            tenant=tenant,
            invoice=invoice,
            amount=Decimal("50000"),
            method=Payment.Method.CASH,
            idempotency_key="pay-1",
            paid_at=timezone.now(),
            actor=owner,
        )
    invoice.refresh_from_db()
    assert invoice.paid_amount == Decimal("40000")
    record_payment(
        tenant=tenant,
        invoice=invoice,
        amount=Decimal("60000"),
        method=Payment.Method.CARD,
        idempotency_key="pay-2",
        paid_at=timezone.now(),
        actor=owner,
    )
    invoice.refresh_from_db()
    assert invoice.status == invoice.Status.PAID
    assert invoice.balance == 0


@pytest.mark.django_db
@override_settings(TELEGRAM_BOT_TOKEN="")
def test_notification_outbox_retries_then_fails(tenant):
    student = Student.objects.create(tenant=tenant, full_name="Student", phone="998901234502")
    contact = NotificationContact.objects.create(
        tenant=tenant,
        student=student,
        address="123456",
        is_verified=True,
    )
    message = queue_notification(contact=contact, body="Test reminder")
    assert message.status == NotificationOutbox.Status.PENDING
    message.attempts = 3
    message.save(update_fields=["attempts"])
    deliver_notification.run(str(message.id))
    message.refresh_from_db()
    assert message.status == NotificationOutbox.Status.FAILED
    assert message.attempts == 4
