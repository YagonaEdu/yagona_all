from django.utils import timezone
from rest_framework import serializers

from users.models import is_plausible_phone

from .models import Lead, LeadActivity, LeadStage, Tag


class LeadStageSerializer(serializers.ModelSerializer):
    class Meta:
        model = LeadStage
        fields = ["id", "name", "position", "is_won", "is_lost"]


class TagSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tag
        fields = ["id", "name", "color"]


class LeadSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lead
        fields = [
            "id",
            "full_name",
            "phone",
            "email",
            "source",
            "source_details",
            "stage",
            "assigned_to",
            "tags",
            "notes",
            "next_follow_up_at",
            "lost_reason",
            "converted_student",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["converted_student", "created_at", "updated_at"]

    def validate_phone(self, value):
        if value and not is_plausible_phone(value):
            raise serializers.ValidationError("Проверьте номер телефона: нужно 9–15 цифр.")
        return value

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        for field in ["stage", "assigned_to"]:
            value = attrs.get(field)
            if value is not None and value.tenant_id != tenant.id:
                raise serializers.ValidationError({field: "Object belongs to another tenant."})
        for tag in attrs.get("tags", []):
            if tag.tenant_id != tenant.id:
                raise serializers.ValidationError({"tags": "Tag belongs to another tenant."})
        return attrs


class LeadActivitySerializer(serializers.ModelSerializer):
    occurred_at = serializers.DateTimeField(default=timezone.now)

    class Meta:
        model = LeadActivity
        fields = ["id", "kind", "content", "occurred_at", "created_by", "created_at"]
        read_only_fields = ["created_by", "created_at"]


class LeadConvertSerializer(serializers.Serializer):
    group_id = serializers.UUIDField(required=False)
