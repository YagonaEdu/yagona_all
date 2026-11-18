from rest_framework import serializers

from vocab.services import display

from . import services
from .models import SelfTest, SelfTestQuestion


class SelfTestQuestionSerializer(serializers.ModelSerializer):
    """A question; its right answer and explanation only once it is answered."""

    expected = serializers.SerializerMethodField()
    explanation = serializers.SerializerMethodField()

    class Meta:
        model = SelfTestQuestion
        fields = [
            "id",
            "order",
            "question_type",
            "prompt",
            "options",
            "given_answer",
            "is_correct",
            "feedback",
            "answered_at",
            "expected",
            "explanation",
        ]
        read_only_fields = fields

    def _revealed(self, obj):
        return obj.answered_at is not None or obj.test.status == SelfTest.Status.FINISHED

    def get_expected(self, obj) -> str | None:
        if not self._revealed(obj):
            return None
        return display(obj.expected) if obj.question_type == "typing" else obj.expected

    def get_explanation(self, obj) -> str | None:
        return obj.explanation if self._revealed(obj) else None


class SelfTestSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    answered_count = serializers.SerializerMethodField()

    class Meta:
        model = SelfTest
        fields = [
            "id",
            "student",
            "student_name",
            "source",
            "source_title",
            "vocab_list",
            "material",
            "kind",
            "status",
            "total",
            "answered_count",
            "correct_count",
            "score_percent",
            "is_demo",
            "created_at",
            "finished_at",
        ]
        read_only_fields = fields

    def get_answered_count(self, obj) -> int:
        cached = getattr(obj, "answered", None)
        if cached is not None:
            return cached
        return obj.questions.exclude(answered_at=None).count()


class SelfTestDetailSerializer(SelfTestSerializer):
    questions = SelfTestQuestionSerializer(many=True, read_only=True)

    class Meta(SelfTestSerializer.Meta):
        fields = [*SelfTestSerializer.Meta.fields, "questions"]
        read_only_fields = fields


class SelfTestCreateSerializer(serializers.Serializer):
    source = serializers.ChoiceField(choices=SelfTest.Source.choices)
    source_id = serializers.UUIDField()
    kind = serializers.ChoiceField(choices=SelfTest.Kind.choices)
    count = serializers.ChoiceField(choices=services.COUNTS)
    language = serializers.ChoiceField(choices=["uz", "ru", "en"], required=False)


class SelfTestAnswerSerializer(serializers.Serializer):
    given_answer = serializers.CharField(max_length=1000, allow_blank=True, trim_whitespace=True)
    language = serializers.ChoiceField(choices=["uz", "ru", "en"], required=False)
