import logging

from django.conf import settings
from django.db import transaction
from rest_framework.exceptions import ValidationError

from ..models import NotificationOutbox

logger = logging.getLogger(__name__)


def queue_notification(*, contact, template=None, context=None, body=None):
    if not contact.is_active or not contact.is_verified:
        raise ValidationError({"contact": "Contact must be active and verified."})
    context = context or {}
    rendered = body if body is not None else template.body.format(**context)
    message = NotificationOutbox.objects.create(
        tenant=contact.tenant,
        contact=contact,
        template=template,
        rendered_body=rendered,
        payload=context,
    )
    if not settings.TELEGRAM_BOT_TOKEN:
        # Stays pending until the bot is configured; make that visible instead of silent.
        logger.warning("TELEGRAM_BOT_TOKEN is not configured; notification %s waits", message.id)
        return message
    from ..tasks import deliver_notification

    # Queue only after commit, or the worker may look for a row that does not exist yet.
    transaction.on_commit(lambda: deliver_notification.delay(str(message.id)))
    return message
