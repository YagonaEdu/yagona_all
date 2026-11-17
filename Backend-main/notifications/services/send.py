import logging

from django.db import transaction
from django.utils import timezone

from ..models import CenterNotification, CenterNotificationRecipient
from .recipients import resolve_recipient_students

logger = logging.getLogger(__name__)


@transaction.atomic
def send_center_notification(
    *,
    tenant,
    created_by,
    title,
    message,
    category,
    priority,
    recipient_type,
    send_push,
    student_ids=None,
    group_id=None,
    course_id=None,
    metadata=None,
):
    students = resolve_recipient_students(
        tenant,
        recipient_type,
        student_ids=student_ids,
        group_id=group_id,
        course_id=course_id,
    )
    if not students:
        from rest_framework.exceptions import ValidationError

        raise ValidationError({"recipients": "No active students with app accounts were found."})

    unique_students = {str(student.id): student for student in students}
    students = list(unique_students.values())

    notification = CenterNotification.objects.create(
        tenant=tenant,
        title=title.strip(),
        message=message.strip(),
        category=category or CenterNotification.Category.ANNOUNCEMENT,
        priority=priority or CenterNotification.Priority.NORMAL,
        recipient_type=recipient_type,
        send_push=bool(send_push),
        created_by=created_by,
        group_id=group_id if recipient_type == "group" else None,
        course_id=course_id if recipient_type == "course" else None,
        recipients_count=len(students),
        metadata=metadata or {},
    )

    now = timezone.now()
    CenterNotificationRecipient.objects.bulk_create(
        [
            CenterNotificationRecipient(
                tenant=tenant,
                notification=notification,
                student=student,
                user=student.user,
                delivered_at=now,
            )
            for student in students
        ],
        ignore_conflicts=True,
    )

    def _dispatch_push():
        from notifications.tasks import deliver_center_notification_push

        try:
            deliver_center_notification_push.delay(str(notification.id))
        except Exception:
            # Push delivery must not roll back a successful notification/publish, but a dead
            # broker has to show up in the logs.
            logger.exception("push dispatch failed for notification %s", notification.id)

    transaction.on_commit(_dispatch_push)
    return notification
