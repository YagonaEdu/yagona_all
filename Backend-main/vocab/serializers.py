from django.db.models import Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from tenants.models import Membership

from . import services
from .models import VocabAnswer, VocabAttempt, VocabExam, VocabList, VocabWord
from .services import display, exam_window_error


def _tenant_check(attrs, request, *fields):
    for field in fields:
        value = attrs.get(field)
        if value is not None and value.tenant_id != request.tenant.id:
            raise serializers.ValidationError({field: "Не найдено."})


class VocabWordSerializer(serializers.ModelSerializer):
    class Meta:
        model = VocabWord
        fields = [
            "id",
            "list",
            "term",
            "translation",
            "transcription",
            "example",
            "part_of_speech",
            "order",
        ]
        read_only_fields = ["id", "list"]


class VocabListSerializer(serializers.ModelSerializer):
    group_name = serializers.CharField(source="group.name", read_only=True, default=None)
    course_name = serializers.CharField(source="course.name", read_only=True, default=None)
    word_count = serializers.IntegerField(read_only=True, default=0)
    learned_count = serializers.IntegerField(read_only=True, default=None)

    class Meta:
        model = VocabList
        fields = [
            "id",
            "course",
            "course_name",
            "group",
            "group_name",
            "title",
            "level",
            "description",
            "is_published",
            "word_count",
            "learned_count",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_by", "created_at", "updated_at"]

    def validate(self, attrs):
        _tenant_check(attrs, self.context["request"], "course", "group")
        group = attrs.get("group", getattr(self.instance, "group", None))
        course = attrs.get("course", getattr(self.instance, "course", None))
        if group and course and group.course_id != course.id:
            raise serializers.ValidationError({"group": "Группа относится к другому курсу."})
        if group and not course:
            attrs["course"] = group.course
        membership = getattr(self.context["request"], "membership", None)
        if membership is not None and membership.role == Membership.Role.TEACHER:
            if not (attrs.get("group", group) or attrs.get("course", course)):
                raise serializers.ValidationError(
                    {"group": "Учитель не может создавать словарь для всего центра."}
                )
        return attrs


class ImportSerializer(serializers.Serializer):
    file = serializers.FileField(required=False)
    text = serializers.CharField(required=False, allow_blank=True)


class ImportResultSerializer(serializers.Serializer):
    created = serializers.IntegerField()
    skipped = serializers.IntegerField()
    errors = serializers.ListField(child=serializers.DictField())


class AttemptSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = VocabAttempt
        fields = [
            "id",
            "status",
            "started_at",
            "deadline_at",
            "finished_at",
            "score_percent",
            "correct_count",
            "total",
        ]
        read_only_fields = fields


class VocabExamSerializer(serializers.ModelSerializer):
    list_title = serializers.CharField(source="list.title", read_only=True)
    group_name = serializers.CharField(source="group.name", read_only=True)
    course_name = serializers.CharField(source="group.course.name", read_only=True)
    state = serializers.SerializerMethodField()
    word_count = serializers.IntegerField(read_only=True, default=None)
    # Student-only fields (null for staff).
    attempts_used = serializers.SerializerMethodField()
    best_score = serializers.SerializerMethodField()
    passed = serializers.SerializerMethodField()
    can_start = serializers.SerializerMethodField()
    in_progress_attempt = serializers.SerializerMethodField()
    last_attempt = serializers.SerializerMethodField()

    class Meta:
        model = VocabExam
        fields = [
            "id",
            "list",
            "list_title",
            "group",
            "group_name",
            "course_name",
            "title",
            "mode",
            "direction",
            "questions_count",
            "word_count",
            "time_limit_sec",
            "opens_at",
            "closes_at",
            "attempts_allowed",
            "pass_score",
            "shuffle",
            "is_published",
            "state",
            "attempts_used",
            "best_score",
            "passed",
            "can_start",
            "in_progress_attempt",
            "last_attempt",
            "created_by",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_by", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context["request"]
        _tenant_check(attrs, request, "list", "group")

        def value(name):
            if name in attrs:
                return attrs[name]
            if self.instance is not None:
                return getattr(self.instance, name)
            field = VocabExam._meta.get_field(name)
            return field.get_default() if not field.is_relation else None

        group, vocab_list = value("group"), value("list")
        membership = getattr(request, "membership", None)
        if membership is not None:
            # Someone else's group is a 403 before anything about the list is revealed.
            services.ensure_teacher_group(membership, attrs.get("group"))
        if (
            vocab_list
            and membership
            and membership.role == Membership.Role.TEACHER
            and not VocabList.objects.filter(
                Q(created_by=membership.user_id) | Q(is_published=True),
                services.teacher_lists_q(membership),
                pk=vocab_list.pk,
            ).exists()
        ):
            raise serializers.ValidationError({"list": "Не найдено."})
        if vocab_list and group:
            if vocab_list.group_id and vocab_list.group_id != group.id:
                raise serializers.ValidationError({"list": "Словарь привязан к другой группе."})
            if vocab_list.course_id and vocab_list.course_id != group.course_id:
                raise serializers.ValidationError({"list": "Словарь другого курса."})
        opens, closes = value("opens_at"), value("closes_at")
        if opens and closes and closes <= opens:
            raise serializers.ValidationError({"closes_at": "Закрытие должно быть позже открытия."})
        if not 1 <= (value("questions_count") or 0) <= 200:
            raise serializers.ValidationError({"questions_count": "От 1 до 200 вопросов."})
        if not 30 <= (value("time_limit_sec") or 0) <= 4 * 3600:
            raise serializers.ValidationError({"time_limit_sec": "От 30 секунд до 4 часов."})
        if (value("pass_score") or 0) > 100:
            raise serializers.ValidationError({"pass_score": "Не больше 100%."})
        if attrs.get("attempts_allowed") == 0:
            raise serializers.ValidationError(
                {"attempts_allowed": "Минимум 1 попытка (пусто — без ограничений)."}
            )
        if self.instance and self.instance.attempts.exists():
            locked = {"list", "group", "mode", "direction", "questions_count"}
            changed = [
                name
                for name in locked
                if name in attrs and attrs[name] != getattr(self.instance, name)
            ]
            if changed:
                raise serializers.ValidationError(
                    {name: "Нельзя менять после начала попыток." for name in changed}
                )
        return attrs

    def _mine(self, obj):
        return getattr(obj, "mine", None)

    def get_state(self, obj) -> str:
        now = timezone.now()
        if obj.opens_at and now < obj.opens_at:
            return "upcoming"
        if exam_window_error(obj, now):
            return "closed"
        return "open"

    def get_attempts_used(self, obj) -> int | None:
        mine = self._mine(obj)
        if mine is None:
            return None
        return sum(1 for row in mine if row.status != VocabAttempt.Status.IN_PROGRESS)

    def get_best_score(self, obj) -> int | None:
        mine = self._mine(obj) or []
        scores = [row.score_percent for row in mine if row.score_percent is not None]
        return max(scores) if scores else None

    def get_passed(self, obj) -> bool | None:
        best = self.get_best_score(obj)
        return None if best is None else best >= obj.pass_score

    def get_can_start(self, obj) -> bool | None:
        mine = self._mine(obj)
        if mine is None:
            return None
        if self.get_in_progress_attempt(obj):
            return True
        if exam_window_error(obj):
            return False
        used = self.get_attempts_used(obj)
        return not obj.attempts_allowed or used < obj.attempts_allowed

    def get_in_progress_attempt(self, obj) -> str | None:
        for row in self._mine(obj) or []:
            if row.status == VocabAttempt.Status.IN_PROGRESS:
                return str(row.id)
        return None

    @extend_schema_field(AttemptSummarySerializer(allow_null=True))
    def get_last_attempt(self, obj):
        finished = [
            row for row in self._mine(obj) or [] if row.status != VocabAttempt.Status.IN_PROGRESS
        ]
        if not finished:
            return None
        return AttemptSummarySerializer(max(finished, key=lambda row: row.started_at)).data


class QuestionSerializer(serializers.ModelSerializer):
    """What the student sees during an attempt: never the right answer."""

    class Meta:
        model = VocabAnswer
        fields = [
            "id",
            "order",
            "question_type",
            "direction",
            "prompt",
            "options",
            "given_answer",
            "answered_at",
        ]
        read_only_fields = fields


class ReviewSerializer(serializers.ModelSerializer):
    expected = serializers.SerializerMethodField()
    word = serializers.UUIDField(source="word_id", read_only=True)

    class Meta:
        model = VocabAnswer
        fields = [
            "id",
            "order",
            "word",
            "question_type",
            "direction",
            "prompt",
            "options",
            "given_answer",
            "expected",
            "is_correct",
        ]
        read_only_fields = fields

    def get_expected(self, obj) -> str:
        return display(obj.expected)


class AttemptSerializer(serializers.ModelSerializer):
    exam_title = serializers.CharField(source="exam.title", read_only=True)
    pass_score = serializers.IntegerField(source="exam.pass_score", read_only=True)
    student_name = serializers.CharField(source="student.full_name", read_only=True)
    passed = serializers.SerializerMethodField()
    server_now = serializers.SerializerMethodField()
    questions = serializers.SerializerMethodField()
    review = serializers.SerializerMethodField()

    class Meta:
        model = VocabAttempt
        fields = [
            "id",
            "exam",
            "exam_title",
            "student",
            "student_name",
            "status",
            "started_at",
            "deadline_at",
            "finished_at",
            "server_now",
            "score_percent",
            "correct_count",
            "total",
            "pass_score",
            "passed",
            "questions",
            "review",
        ]
        read_only_fields = fields

    def _detail(self):
        return self.context.get("detail", False)

    def get_passed(self, obj) -> bool | None:
        if obj.score_percent is None:
            return None
        return obj.score_percent >= obj.exam.pass_score

    def get_server_now(self, obj) -> str:
        return timezone.now().isoformat()

    @extend_schema_field(QuestionSerializer(many=True, allow_null=True))
    def get_questions(self, obj):
        if not self._detail() or obj.status != VocabAttempt.Status.IN_PROGRESS:
            return None
        return QuestionSerializer(obj.answers.all(), many=True).data

    @extend_schema_field(ReviewSerializer(many=True, allow_null=True))
    def get_review(self, obj):
        if not self._detail() or obj.status == VocabAttempt.Status.IN_PROGRESS:
            return None
        return ReviewSerializer(obj.answers.all(), many=True).data


class AnswerInputSerializer(serializers.Serializer):
    given_answer = serializers.CharField(allow_blank=True, max_length=300)


class ExamResultRowSerializer(serializers.Serializer):
    student = serializers.UUIDField()
    student_name = serializers.CharField()
    status = serializers.ChoiceField(choices=["not_started", "in_progress", "done"])
    attempts_used = serializers.IntegerField()
    best_score = serializers.IntegerField(allow_null=True)
    passed = serializers.BooleanField(allow_null=True)
    last_finished_at = serializers.DateTimeField(allow_null=True)
    best_attempt = serializers.UUIDField(allow_null=True)


class PracticeCardSerializer(serializers.ModelSerializer):
    list_title = serializers.CharField(source="list.title", read_only=True)
    box = serializers.SerializerMethodField()
    exercise = serializers.SerializerMethodField()

    class Meta:
        model = VocabWord
        fields = [
            "id",
            "list",
            "list_title",
            "term",
            "translation",
            "transcription",
            "example",
            "part_of_speech",
            "box",
            "exercise",
        ]
        read_only_fields = fields

    def get_box(self, obj) -> int | None:
        return self.context.get("boxes", {}).get(obj.id)

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_exercise(self, obj):
        """The task for this card: choice | reverse | sentence | flashcard (see services)."""
        return self.context.get("exercises", {}).get(obj.id)


class PracticeQueueSerializer(serializers.Serializer):
    due_count = serializers.IntegerField()
    cards = PracticeCardSerializer(many=True)


class ReviewInputSerializer(serializers.Serializer):
    word_id = serializers.UUIDField()
    known = serializers.BooleanField()


class ReviewResultSerializer(serializers.Serializer):
    word = serializers.UUIDField(source="word_id")
    box = serializers.IntegerField()
    next_review_at = serializers.DateTimeField()


class AddToPracticeSerializer(serializers.Serializer):
    word_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=500)
