from rest_framework import serializers

from tenants.models import Membership

from .models import Lesson, ScheduleRule


class ScheduleRuleSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScheduleRule
        fields = [
            "id",
            "group",
            "teacher",
            "room",
            "weekday",
            "starts_at",
            "ends_at",
            "valid_from",
            "valid_until",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        for field in ["group", "teacher", "room"]:
            value = attrs.get(field, getattr(self.instance, field, None))
            if value and value.tenant_id != tenant.id:
                raise serializers.ValidationError({field: "Object belongs to another tenant."})
        teacher = attrs.get("teacher", getattr(self.instance, "teacher", None))
        if teacher and teacher.role != Membership.Role.TEACHER:
            raise serializers.ValidationError(
                {"teacher": "The selected membership must have the teacher role."}
            )
        starts_at = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        ends_at = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        valid_from = attrs.get("valid_from", getattr(self.instance, "valid_from", None))
        valid_until = attrs.get("valid_until", getattr(self.instance, "valid_until", None))
        if starts_at and ends_at and starts_at >= ends_at:
            raise serializers.ValidationError({"ends_at": "End must be after start."})
        if valid_from and valid_until and valid_from > valid_until:
            raise serializers.ValidationError({"valid_until": "End date must not precede start."})
        return attrs


class LessonSerializer(serializers.ModelSerializer):
    # Display names so cabinets don't have to join groups, courses, rooms and staff themselves.
    group_name = serializers.CharField(source="group.name", read_only=True)
    course = serializers.UUIDField(source="group.course_id", read_only=True)
    course_name = serializers.CharField(source="group.course.name", read_only=True)
    room_name = serializers.CharField(source="room.name", read_only=True)
    teacher_name = serializers.SerializerMethodField()

    class Meta:
        model = Lesson
        fields = [
            "id",
            "group",
            "group_name",
            "course",
            "course_name",
            "teacher",
            "teacher_name",
            "room",
            "room_name",
            "schedule_rule",
            "starts_at",
            "ends_at",
            "topic",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def get_teacher_name(self, obj) -> str:
        user = obj.teacher.user if obj.teacher_id else None
        if user is None:
            return ""
        return user.get_full_name() or user.email or ""
