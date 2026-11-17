"""Learning notifications (homework, vocab): in-app inbox + push, plus Telegram.

Delivery is best effort: a missing app login or Telegram contact must
never fail the teacher's or student's request.
"""

import logging
from zoneinfo import ZoneInfo

from django.utils import timezone

from ..models import CenterNotification, NotificationContact, NotificationTemplate
from . import queue_notification
from .send import send_center_notification

logger = logging.getLogger(__name__)

DEFAULT_TEMPLATES = {
    "homework_new": "Новое домашнее задание «{title}» ({group}). Срок: {due}.",
    "homework_due_tomorrow": "Напоминание: завтра срок сдачи «{title}» — {due}.",
    "homework_reminder": "Напоминание: сдайте «{title}». Срок: {due}.",
    "homework_graded": "Работа «{title}» проверена. {result}",
    "homework_returned": "Работа «{title}» возвращена на доработку. {feedback}",
    "vocab_exam_opened": "Открыт экзамен по словам «{title}». Доступен до {closes}.",
    "vocab_exam_result": "Экзамен «{title}»: {score}% — {verdict}.",
}


def format_when(tenant, value):
    if value is None:
        return "без срока"
    try:
        zone = ZoneInfo(tenant.timezone or "Asia/Tashkent")
    except (KeyError, ValueError):
        zone = ZoneInfo("Asia/Tashkent")
    return timezone.localtime(value, zone).strftime("%d.%m.%Y %H:%M")


def _template(tenant, key):
    template, _ = NotificationTemplate.objects.get_or_create(
        tenant=tenant, key=key, defaults={"body": DEFAULT_TEMPLATES[key]}
    )
    return template if template.is_active else None


def notify_students(*, tenant, students, key, context, title, actor=None, metadata=None):
    students = [student for student in students if student is not None]
    if not students:
        return
    message = DEFAULT_TEMPLATES[key].format(**context)
    with_app = [str(student.id) for student in students if student.user_id]
    if with_app:
        try:
            send_center_notification(
                tenant=tenant,
                created_by=actor,
                title=title,
                message=message,
                category=CenterNotification.Category.STUDENTS,
                priority=CenterNotification.Priority.NORMAL,
                recipient_type=CenterNotification.RecipientType.STUDENTS,
                send_push=True,
                student_ids=with_app,
                metadata=metadata or {},
            )
        except Exception:  # noqa: BLE001 - delivery must not break the request
            logger.exception("in-app notification %s failed", key)

    template = _template(tenant, key)
    if template is None:
        return
    contacts = NotificationContact.objects.filter(
        tenant=tenant,
        student__in=students,
        kind=NotificationContact.Kind.TELEGRAM,
        is_active=True,
        is_verified=True,
    )
    for contact in contacts:
        try:
            queue_notification(contact=contact, template=template, context=context)
        except Exception:  # noqa: BLE001
            logger.exception("telegram notification %s failed for %s", key, contact.id)
