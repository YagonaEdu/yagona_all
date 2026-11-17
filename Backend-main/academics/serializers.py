from rest_framework import serializers

from tenants.models import Membership

from .models import Course, Enrollment, Group, Room
from .services import enroll_student


class CourseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Course
        fields = [
            "id",
            "name",
            "description",
            "price",
            "currency",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]


class RoomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Room
        fields = ["id", "name", "capacity", "is_active"]


class GroupSerializer(serializers.ModelSerializer):
    active_students = serializers.IntegerField(read_only=True)

    class Meta:
        model = Group
        fields = [
            "id",
            "course",
            "name",
            "teacher",
            "capacity",
            "active_students",
            "start_date",
            "end_date",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        course = attrs.get("course", getattr(self.instance, "course", None))
        teacher = attrs.get("teacher", getattr(self.instance, "teacher", None))
        if course and course.tenant_id != tenant.id:
            raise serializers.ValidationError({"course": "Course belongs to another tenant."})
        if teacher and (teacher.tenant_id != tenant.id or teacher.role != Membership.Role.TEACHER):
            raise serializers.ValidationError({"teacher": "Teacher membership is invalid."})
        return attrs


class EnrollmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Enrollment
        fields = ["id", "student", "group", "status", "joined_at", "ended_at", "created_at"]
        read_only_fields = ["created_at"]

    def create(self, validated_data):
        request = self.context["request"]
        return enroll_student(
            student=validated_data["student"],
            group=validated_data["group"],
            actor=request.user,
            request=request,
            joined_at=validated_data.get("joined_at"),
        )

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        student = attrs.get("student", getattr(self.instance, "student", None))
        group = attrs.get("group", getattr(self.instance, "group", None))
        if student is None or group is None:
            raise serializers.ValidationError("Student and group are required.")
        if student.tenant_id != tenant.id or group.tenant_id != tenant.id:
            raise serializers.ValidationError("Student and group must belong to the active tenant.")
        return attrs

    def update(self, instance, validated_data):
        # Moving a student goes through enroll (capacity, duplicates, audit), not a PATCH.
        for field in ("student", "group"):
            if field in validated_data and validated_data[field] != getattr(instance, field):
                raise serializers.ValidationError(
                    {field: "Нельзя изменить. Отчислите и зачислите заново."}
                )
        status = validated_data.get("status")
        if status == Enrollment.Status.ACTIVE and instance.status != Enrollment.Status.ACTIVE:
            group = instance.group
            active = group.enrollments.filter(status=Enrollment.Status.ACTIVE).count()
            if active >= group.capacity:
                raise serializers.ValidationError({"group": "Group capacity has been reached."})
            validated_data.setdefault("ended_at", None)
        if status == Enrollment.Status.CANCELLED and "ended_at" not in validated_data:
            from django.utils import timezone

            validated_data.setdefault("ended_at", timezone.localdate())
        return super().update(instance, validated_data)
