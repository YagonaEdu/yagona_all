import logging
from datetime import timedelta

import httpx
from celery import shared_task
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from .models import NotificationOutbox

logger = logging.getLogger(__name__)


@shared_task(bind=True, max_retries=4)
def deliver_notification(self, message_id):
    with transaction.atomic():
        message = (
            NotificationOutbox.objects.select_for_update()
            .select_related("contact")
            .filter(id=message_id)
            .first()
        )
        if message is None:
            logger.warning("notification %s no longer exists", message_id)
            return message_id
        if message.status in {NotificationOutbox.Status.SENT, NotificationOutbox.Status.CANCELLED}:
            return message_id
        message.status = NotificationOutbox.Status.PROCESSING
        message.attempts += 1
        message.save(update_fields=["status", "attempts", "updated_at"])
    try:
        if not settings.TELEGRAM_BOT_TOKEN:
            raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")
        response = httpx.post(
            f"https://api.telegram.org/bot{settings.TELEGRAM_BOT_TOKEN}/sendMessage",
            json={"chat_id": message.contact.address, "text": message.rendered_body},
            timeout=10,
        )
        response.raise_for_status()
    except Exception as exc:
        # The request URL embeds the bot token: never store or log the raw exception text.
        if isinstance(exc, httpx.HTTPStatusError):
            safe_error = f"Telegram HTTP {exc.response.status_code}"
        else:
            safe_error = str(exc)
            if settings.TELEGRAM_BOT_TOKEN:
                safe_error = safe_error.replace(settings.TELEGRAM_BOT_TOKEN, "***")
        message.status = (
            NotificationOutbox.Status.FAILED
            if message.attempts >= self.max_retries
            else NotificationOutbox.Status.PENDING
        )
        logger.warning(
            "notification %s failed (attempt %s): %s", message.id, message.attempts, safe_error
        )
        message.last_error = safe_error[:1000]
        message.next_attempt_at = timezone.now() + timedelta(minutes=2**message.attempts)
        message.save(update_fields=["status", "last_error", "next_attempt_at", "updated_at"])
        if message.status != NotificationOutbox.Status.FAILED:
            raise self.retry(
                exc=RuntimeError(safe_error), countdown=60 * (2**message.attempts)
            ) from None
        return message_id
    message.status = NotificationOutbox.Status.SENT
    message.sent_at = timezone.now()
    message.last_error = ""
    message.save(update_fields=["status", "sent_at", "last_error", "updated_at"])
    return message_id


@shared_task(bind=True, max_retries=2)
def deliver_center_notification_push(self, notification_id):
    from notifications.models import CenterNotification, CenterNotificationRecipient
    from notifications.services.push import send_push_to_user

    try:
        notification = CenterNotification.objects.get(id=notification_id)
    except CenterNotification.DoesNotExist:
        return notification_id
    if not notification.send_push:
        return notification_id

    data = {
        "notification_id": str(notification.id),
        "category": notification.category,
        "route": notification.metadata.get("route") or notification.category,
    }
    if notification.metadata.get("entity_id"):
        data["entity_id"] = str(notification.metadata["entity_id"])

    # A re-run (retry, redelivery) must not push twice to those already reached.
    recipients = CenterNotificationRecipient.objects.filter(
        notification=notification, push_sent_at__isnull=True
    ).select_related("user")
    for recipient in recipients:
        ok, error = send_push_to_user(
            recipient.user_id,
            title=notification.title,
            body=notification.message,
            data=data,
        )
        now = timezone.now()
        if ok:
            recipient.push_sent_at = now
            recipient.push_error = ""
            recipient.save(update_fields=["push_sent_at", "push_error", "updated_at"])
        elif error:
            recipient.push_failed_at = now
            recipient.push_error = error[:255]
            recipient.save(update_fields=["push_failed_at", "push_error", "updated_at"])
    return notification_id
