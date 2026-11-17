from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import (
    CenterNotification,
    CenterNotificationRecipient,
    DeviceToken,
    NotificationContact,
    NotificationOutbox,
    NotificationTemplate,
)

ENTITY_KEYS = ("homework_id", "material_id", "exam_id", "attempt_id", "lesson_id", "invoice_id")


class NotificationContactSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationContact
        fields = [
            "id",
            "student",
            "guardian",
            "kind",
            "address",
            "is_verified",
            "is_active",
            "verified_at",
            "created_at",
        ]
        read_only_fields = ["is_verified", "verified_at", "created_at"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        student = attrs.get("student", getattr(self.instance, "student", None))
        guardian = attrs.get("guardian", getattr(self.instance, "guardian", None))
        if bool(student) == bool(guardian):
            raise serializers.ValidationError("Exactly one of student or guardian is required.")
        target = student or guardian
        if target.tenant_id != tenant.id:
            raise serializers.ValidationError("Contact target belongs to another tenant.")
        return attrs


class NotificationTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationTemplate
        fields = ["id", "key", "body", "is_active"]


class NotificationOutboxSerializer(serializers.ModelSerializer):
    class Meta:
        model = NotificationOutbox
        fields = [
            "id",
            "contact",
            "template",
            "rendered_body",
            "payload",
            "status",
            "attempts",
            "next_attempt_at",
            "last_error",
            "sent_at",
            "created_at",
        ]


class SendTestSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=1000)


class TelegramWebhookSerializer(serializers.Serializer):
    update_id = serializers.IntegerField()
    message = serializers.JSONField(required=False)
    callback_query = serializers.JSONField(required=False)


class TelegramWebhookResponseSerializer(serializers.Serializer):
    ok = serializers.BooleanField()


class CenterNotificationSendSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=200)
    message = serializers.CharField()
    category = serializers.ChoiceField(
        choices=CenterNotification.Category.choices,
        required=False,
        default=CenterNotification.Category.ANNOUNCEMENT,
    )
    priority = serializers.ChoiceField(
        choices=CenterNotification.Priority.choices,
        required=False,
        default=CenterNotification.Priority.NORMAL,
    )
    recipient_type = serializers.ChoiceField(choices=CenterNotification.RecipientType.choices)
    student_ids = serializers.ListField(
        child=serializers.UUIDField(), required=False, allow_empty=True
    )
    group_id = serializers.UUIDField(required=False, allow_null=True)
    course_id = serializers.UUIDField(required=False, allow_null=True)
    send_push = serializers.BooleanField(required=False, default=False)
    metadata = serializers.JSONField(required=False)


class CenterNotificationInboxSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="notification.id", read_only=True)
    title = serializers.CharField(source="notification.title", read_only=True)
    message = serializers.CharField(source="notification.message", read_only=True)
    category = serializers.CharField(source="notification.category", read_only=True)
    priority = serializers.CharField(source="notification.priority", read_only=True)
    created_at = serializers.DateTimeField(source="notification.created_at", read_only=True)
    read = serializers.SerializerMethodField()
    data = serializers.SerializerMethodField()

    class Meta:
        model = CenterNotificationRecipient
        fields = [
            "id",
            "title",
            "message",
            "category",
            "priority",
            "created_at",
            "read",
            "read_at",
            "delivered_at",
            "data",
        ]

    def get_read(self, obj) -> bool:
        return obj.read_at is not None

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_data(self, obj):
        metadata = obj.notification.metadata or {}
        # Producers store the target under their own key (homework_id, exam_id, …).
        entity_id = metadata.get("entity_id") or next(
            (metadata[key] for key in ENTITY_KEYS if metadata.get(key)), None
        )
        return {
            "route": metadata.get("route") or obj.notification.category,
            "entity_id": entity_id,
        }


class CenterNotificationSentSerializer(serializers.ModelSerializer):
    sender_name = serializers.SerializerMethodField()
    read_count = serializers.IntegerField(read_only=True)
    unread_count = serializers.IntegerField(read_only=True)
    push_sent_count = serializers.IntegerField(read_only=True)
    push_failed_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = CenterNotification
        fields = [
            "id",
            "title",
            "message",
            "category",
            "priority",
            "recipient_type",
            "recipients_count",
            "send_push",
            "sender_name",
            "read_count",
            "unread_count",
            "push_sent_count",
            "push_failed_count",
            "group",
            "course",
            "created_at",
        ]

    def get_sender_name(self, obj) -> str:
        user = obj.created_by
        if not user:
            return "Учебный центр"
        name = user.get_full_name()
        return name or user.email or "Учебный центр"


class CenterNotificationSentDetailSerializer(CenterNotificationSentSerializer):
    recipients = serializers.SerializerMethodField()

    class Meta(CenterNotificationSentSerializer.Meta):
        fields = CenterNotificationSentSerializer.Meta.fields + ["recipients", "metadata"]

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_recipients(self, obj):
        rows = obj.recipients.select_related("student").all()[:200]
        return [
            {
                "id": str(row.id),
                "student_id": str(row.student_id),
                "student_name": row.student.full_name,
                "read": row.read_at is not None,
                "read_at": row.read_at,
                "delivered_at": row.delivered_at,
                "push_sent_at": row.push_sent_at,
                "push_failed_at": row.push_failed_at,
                "push_error": row.push_error,
            }
            for row in rows
        ]


class DeviceTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceToken
        fields = ["id", "token", "platform", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "is_active", "created_at", "updated_at"]
