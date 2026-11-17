from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from core.files import signed_file_url

from .models import Homework, HomeworkAttachment, HomeworkSubmission, SubmissionFile
from .services import can_edit, can_submit, deadline_passed, edit_block_reason
from .validators import UPLOAD_RULES


class HomeworkAttachmentSerializer(serializers.ModelSerializer):
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = HomeworkAttachment
        fields = ["id", "title", "url", "original_name", "size", "download_url", "created_at"]
        read_only_fields = fields

    @extend_schema_field(OpenApiTypes.URI)
    def get_download_url(self, obj):
        return signed_file_url(obj, request=self.context.get("request"))


class AttachmentCreateSerializer(serializers.Serializer):
    file = serializers.FileField(required=False)
    url = serializers.URLField(required=False, allow_blank=True, max_length=500)
    title = serializers.CharField(required=False, allow_blank=True, max_length=200)


class SubmissionFileSerializer(serializers.ModelSerializer):
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = SubmissionFile
        fields = ["id", "original_name", "size", "content_type", "download_url", "created_at"]
        read_only_fields = fields

    @extend_schema_field(OpenApiTypes.URI)
    def get_download_url(self, obj):
        return signed_file_url(obj, request=self.context.get("request"))


class SubmissionFileUploadSerializer(serializers.Serializer):
    file = serializers.FileField()


class HomeworkSubmissionSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    homework_title = serializers.CharField(source="homework.title", read_only=True)
    homework_due_at = serializers.DateTimeField(source="homework.due_at", read_only=True)
    max_score = serializers.IntegerField(source="homework.max_score", read_only=True)
    files = SubmissionFileSerializer(many=True, read_only=True)
    can_edit = serializers.SerializerMethodField()
    can_submit = serializers.SerializerMethodField()
    edit_block_reason = serializers.SerializerMethodField()

    class Meta:
        model = HomeworkSubmission
        fields = [
            "id",
            "homework",
            "homework_title",
            "homework_due_at",
            "max_score",
            "student",
            "student_name",
            "status",
            "text",
            "link",
            "files",
            "submitted_at",
            "attempt",
            "score",
            "feedback",
            "graded_at",
            "can_edit",
            "can_submit",
            "edit_block_reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_can_edit(self, obj) -> bool:
        return can_edit(obj)

    def get_can_submit(self, obj) -> bool:
        return can_submit(obj)

    def get_edit_block_reason(self, obj) -> str | None:
        return edit_block_reason(obj)


class DraftSerializer(serializers.Serializer):
    text = serializers.CharField(required=False, allow_blank=True, max_length=20000)
    link = serializers.URLField(required=False, allow_blank=True, max_length=500)


class GradeSerializer(serializers.Serializer):
    score = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    feedback = serializers.CharField(required=False, allow_blank=True, max_length=5000)


class ReturnSerializer(serializers.Serializer):
    feedback = serializers.CharField(max_length=5000)


class HomeworkSerializer(serializers.ModelSerializer):
    group_name = serializers.CharField(source="group.name", read_only=True)
    course = serializers.UUIDField(source="group.course_id", read_only=True)
    course_name = serializers.CharField(source="group.course.name", read_only=True)
    attachments = HomeworkAttachmentSerializer(many=True, read_only=True)
    is_overdue = serializers.SerializerMethodField()
    # Staff-only counters (annotated in the view); null for students.
    total_students = serializers.IntegerField(read_only=True, default=None)
    submitted_count = serializers.IntegerField(read_only=True, default=None)
    graded_count = serializers.IntegerField(read_only=True, default=None)
    returned_count = serializers.IntegerField(read_only=True, default=None)
    my_submission = serializers.SerializerMethodField()
    upload_rules = serializers.SerializerMethodField()

    class Meta:
        model = Homework
        fields = [
            "id",
            "group",
            "group_name",
            "course",
            "course_name",
            "lesson",
            "title",
            "description",
            "due_at",
            "max_score",
            "allow_late",
            "allow_resubmit",
            "is_published",
            "published_at",
            "is_overdue",
            "attachments",
            "created_by",
            "total_students",
            "submitted_count",
            "graded_count",
            "returned_count",
            "my_submission",
            "upload_rules",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["published_at", "created_by", "created_at", "updated_at"]

    def validate_max_score(self, value):
        if value is not None and value < 1:
            raise serializers.ValidationError("Максимальный балл должен быть не меньше 1.")
        return value

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        group = attrs.get("group", getattr(self.instance, "group", None))
        if group is not None and group.tenant_id != tenant.id:
            raise serializers.ValidationError({"group": "Группа не найдена."})
        lesson = attrs.get("lesson", getattr(self.instance, "lesson", None))
        if lesson is not None and (lesson.tenant_id != tenant.id or lesson.group_id != group.id):
            raise serializers.ValidationError({"lesson": "Урок не относится к этой группе."})
        return attrs

    def get_is_overdue(self, obj) -> bool:
        return deadline_passed(obj, timezone.now())

    @extend_schema_field(HomeworkSubmissionSerializer(allow_null=True))
    def get_my_submission(self, obj):
        mine = getattr(obj, "mine", None)
        if mine is None:
            return None
        return HomeworkSubmissionSerializer(mine[0], context=self.context).data if mine else None

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_upload_rules(self, obj):
        return UPLOAD_RULES


class TeacherSubmissionRowSerializer(serializers.Serializer):
    """One row per enrolled student; ``id`` is null when nothing was handed in."""

    id = serializers.UUIDField(allow_null=True)
    student = serializers.UUIDField()
    student_name = serializers.CharField()
    status = serializers.CharField()
    text = serializers.CharField(allow_blank=True)
    link = serializers.CharField(allow_blank=True)
    files = SubmissionFileSerializer(many=True)
    submitted_at = serializers.DateTimeField(allow_null=True)
    attempt = serializers.IntegerField()
    score = serializers.IntegerField(allow_null=True)
    feedback = serializers.CharField(allow_blank=True)
    graded_at = serializers.DateTimeField(allow_null=True)
