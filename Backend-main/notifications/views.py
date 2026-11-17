import hmac

from django.conf import settings
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from core.viewsets import TenantModelViewSet, TenantReadOnlyModelViewSet
from tenants.models import Membership

from .models import NotificationContact, NotificationOutbox, NotificationTemplate
from .serializers import (
    NotificationContactSerializer,
    NotificationOutboxSerializer,
    NotificationTemplateSerializer,
    SendTestSerializer,
    TelegramWebhookResponseSerializer,
    TelegramWebhookSerializer,
)
from .services import queue_notification

WRITE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]


class NotificationContactViewSet(TenantModelViewSet):
    queryset = NotificationContact.objects.select_related("student", "guardian")
    serializer_class = NotificationContactSerializer
    allowed_roles = WRITE_ROLES
    filterset_fields = ["kind", "is_verified", "is_active", "student", "guardian"]

    @action(detail=True, methods=["post"])
    def verify(self, request, pk=None):
        contact = self.get_object()
        contact.is_verified = True
        contact.verified_at = timezone.now()
        contact.save(update_fields=["is_verified", "verified_at", "updated_at"])
        return Response(self.get_serializer(contact).data)

    @action(detail=True, methods=["post"], url_path="send-test")
    def send_test(self, request, pk=None):
        serializer = SendTestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = queue_notification(
            contact=self.get_object(), body=serializer.validated_data["body"]
        )
        return Response(NotificationOutboxSerializer(message).data, status=status.HTTP_201_CREATED)


class NotificationTemplateViewSet(TenantModelViewSet):
    queryset = NotificationTemplate.objects.all()
    serializer_class = NotificationTemplateSerializer
    allowed_roles = WRITE_ROLES


class NotificationOutboxViewSet(TenantReadOnlyModelViewSet):
    queryset = NotificationOutbox.objects.select_related("contact", "template")
    serializer_class = NotificationOutboxSerializer
    allowed_roles = WRITE_ROLES
    filterset_fields = ["contact", "template", "status"]


class TelegramWebhookView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        request=TelegramWebhookSerializer,
        responses=TelegramWebhookResponseSerializer,
    )
    def post(self, request):
        supplied = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
        configured = settings.TELEGRAM_WEBHOOK_SECRET
        if not configured or not hmac.compare_digest(configured, supplied):
            raise PermissionDenied("Invalid Telegram webhook secret.")
        return Response({"ok": True})
