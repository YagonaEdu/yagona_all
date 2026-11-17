from decimal import Decimal

from rest_framework import serializers

from .models import NotebookCheck


class NotebookCheckCreateSerializer(serializers.Serializer):
    image = serializers.FileField(required=False, help_text="JPG/PNG/WEBP up to 8 MB")
    task = serializers.CharField(required=False, allow_blank=True, max_length=4000, default="")
    answer_key = serializers.CharField(
        required=False, allow_blank=True, max_length=2000, default=""
    )
    max_score = serializers.DecimalField(
        max_digits=5,
        decimal_places=1,
        min_value=Decimal("0.5"),
        max_value=Decimal("100"),
        required=False,
        default=Decimal("5"),
    )
    language = serializers.ChoiceField(choices=NotebookCheck.Language.choices, required=False)
    student = serializers.UUIDField(required=False, allow_null=True)
    homework_submission = serializers.UUIDField(required=False, allow_null=True)
    group = serializers.UUIDField(required=False, allow_null=True)


class NotebookReviewSerializer(serializers.Serializer):
    final_score = serializers.DecimalField(max_digits=5, decimal_places=1, min_value=Decimal("0"))
    teacher_comment = serializers.CharField(
        required=False, allow_blank=True, max_length=2000, default=""
    )
    # False when the homework screen already graded the submission itself.
    apply_to_homework = serializers.BooleanField(required=False, default=True)


class NotebookCheckSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.full_name", default=None, read_only=True)
    created_by_name = serializers.SerializerMethodField()
    reviewed_by_name = serializers.SerializerMethodField()
    max_score = serializers.FloatField()
    ai_score = serializers.FloatField(allow_null=True)
    final_score = serializers.FloatField(allow_null=True)
    needs_teacher_review = serializers.SerializerMethodField()
    homework_title = serializers.CharField(
        source="homework_submission.homework.title", default=None, read_only=True
    )
    group_name = serializers.CharField(source="group.name", default=None, read_only=True)

    class Meta:
        model = NotebookCheck
        fields = [
            "id",
            "student",
            "student_name",
            "homework_submission",
            "homework_title",
            "group",
            "group_name",
            "task",
            "answer_key",
            "max_score",
            "language",
            "result",
            "ai_score",
            "final_score",
            "teacher_comment",
            "topic",
            "is_demo",
            "needs_teacher_review",
            "created_by_name",
            "reviewed_by_name",
            "reviewed_at",
            "created_at",
        ]
        read_only_fields = fields

    @staticmethod
    def _name(membership):
        if membership is None:
            return None
        user = membership.user
        return f"{user.first_name} {user.last_name}".strip() or user.email or user.phone

    def get_created_by_name(self, obj) -> str | None:
        return self._name(obj.created_by)

    def get_reviewed_by_name(self, obj) -> str | None:
        return self._name(obj.reviewed_by)

    def get_needs_teacher_review(self, obj) -> bool:
        return bool((obj.result or {}).get("needs_teacher_review"))


class WeakTopicSerializer(serializers.Serializer):
    topic = serializers.CharField()
    count = serializers.IntegerField()
    last_seen = serializers.DateTimeField()
    types = serializers.ListField(child=serializers.DictField())


class WeakTopicsSerializer(serializers.Serializer):
    student = serializers.UUIDField()
    student_name = serializers.CharField()
    days = serializers.IntegerField()
    topics = WeakTopicSerializer(many=True)
