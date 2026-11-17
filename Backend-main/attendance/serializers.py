from rest_framework import serializers

from students.models import Student

from .models import Attendance


class AttendanceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Attendance
        fields = ["id", "student", "status", "comment", "marked_by", "created_at", "updated_at"]
        read_only_fields = ["marked_by", "created_at", "updated_at"]


class AttendanceHistorySerializer(serializers.ModelSerializer):
    lesson_starts_at = serializers.DateTimeField(source="lesson.starts_at", read_only=True)
    lesson_status = serializers.CharField(source="lesson.status", read_only=True)
    lesson_topic = serializers.CharField(source="lesson.topic", read_only=True)
    group = serializers.UUIDField(source="lesson.group_id", read_only=True)
    group_name = serializers.CharField(source="lesson.group.name", read_only=True)
    course = serializers.UUIDField(source="lesson.group.course_id", read_only=True)
    course_name = serializers.CharField(source="lesson.group.course.name", read_only=True)

    class Meta:
        model = Attendance
        fields = [
            "id",
            "lesson",
            "student",
            "status",
            "comment",
            "lesson_starts_at",
            "lesson_status",
            "lesson_topic",
            "group",
            "group_name",
            "course",
            "course_name",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class AttendanceEntrySerializer(serializers.Serializer):
    student = serializers.PrimaryKeyRelatedField(queryset=Student.objects.all())
    status = serializers.ChoiceField(choices=Attendance.Status.choices)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=500)


class AttendanceBatchSerializer(serializers.Serializer):
    entries = AttendanceEntrySerializer(many=True, allow_empty=False)

    def validate_entries(self, entries):
        tenant = self.context["request"].tenant
        ids = [entry["student"].id for entry in entries]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("Each student may appear only once.")
        if any(entry["student"].tenant_id != tenant.id for entry in entries):
            raise serializers.ValidationError("Student belongs to another tenant.")
        return entries
