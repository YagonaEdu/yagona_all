"""
Output shapes of the maths API. Library texts come out in one language (see
services.text); exercise answers never leave the server before the student answers.
"""

from rest_framework import serializers

from academics.models import Course, Group

from .models import MathAccess
from .services import text


def category_data(category, lang, topics):
    return {
        "id": category.id,
        "slug": category.slug,
        "title": text(category.title, lang),
        "description": text(category.description, lang),
        "icon": category.icon,
        "topics": topics,
    }


def topic_data(topic, lang, *, lessons_total=0, lessons_completed=0):
    return {
        "id": topic.id,
        "slug": topic.slug,
        "category": topic.category.slug,
        "title": text(topic.title, lang),
        "description": text(topic.description, lang),
        "lessons_total": lessons_total,
        "lessons_completed": lessons_completed,
    }


def progress_data(progress):
    if progress is None:
        return {"status": "not_started", "best_quiz_score": None, "time_spent_sec": 0}
    return {
        "status": progress.status,
        "best_quiz_score": progress.best_quiz_score,
        "time_spent_sec": progress.time_spent_sec,
        "started_at": progress.started_at,
        "completed_at": progress.completed_at,
        "last_opened_at": progress.last_opened_at,
    }


def lesson_brief(lesson, lang, progress=None):
    return {
        "id": lesson.id,
        "slug": lesson.slug,
        "topic": lesson.topic.slug,
        "topic_title": text(lesson.topic.title, lang),
        "title": text(lesson.title, lang),
        "summary": text(lesson.summary, lang),
        "minutes": lesson.minutes,
        "progress": progress_data(progress),
    }


def block_data(block, lang):
    return {
        "id": block.id,
        "kind": block.kind,
        "title": text(block.title, lang),
        "body": text(block.body, lang),
        "steps": [text(step, lang) for step in block.steps or []],
    }


def exercise_data(exercise, lang):
    data = {
        "id": exercise.id,
        "kind": exercise.kind,
        "purpose": exercise.purpose,
        "prompt": text(exercise.prompt, lang),
        "options": [
            {"id": str(item.get("id")), "label": text(item.get("label"), lang)}
            for item in exercise.options or []
        ],
    }
    if exercise.kind == "number" and exercise.answer.get("unit"):
        data["unit"] = exercise.answer["unit"]  # shown next to the input, not the answer itself
    return data


def lesson_detail(lesson, lang, *, progress, blocks, practice, quiz, neighbours):
    return {
        **lesson_brief(lesson, lang, progress),
        "pass_score": lesson.pass_score,
        "blocks": [block_data(block, lang) for block in blocks],
        "practice": [exercise_data(item, lang) for item in practice],
        "quiz": [exercise_data(item, lang) for item in quiz],
        "previous": neighbours[0],
        "next": neighbours[1],
    }


def quiz_attempt_data(attempt):
    return {
        "id": attempt.id,
        "score_percent": attempt.score_percent,
        "correct_count": attempt.correct_count,
        "total": attempt.total,
        "passed": attempt.passed,
        "created_at": attempt.created_at,
    }


# --- input -----------------------------------------------------------------------


class CheckInputSerializer(serializers.Serializer):
    answer = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    give_up = serializers.BooleanField(required=False, default=False)


class QuizInputSerializer(serializers.Serializer):
    answers = serializers.DictField(
        child=serializers.CharField(max_length=200, allow_blank=True), allow_empty=True
    )


class TimeInputSerializer(serializers.Serializer):
    seconds = serializers.IntegerField(min_value=0, max_value=3600)


class MathAccessSerializer(serializers.ModelSerializer):
    course = serializers.PrimaryKeyRelatedField(
        queryset=Course.objects.all(), required=False, allow_null=True
    )
    group = serializers.PrimaryKeyRelatedField(
        queryset=Group.objects.all(), required=False, allow_null=True
    )
    course_name = serializers.CharField(source="course.name", read_only=True, default="")
    group_name = serializers.CharField(source="group.name", read_only=True, default="")

    class Meta:
        model = MathAccess
        fields = ["id", "course", "group", "course_name", "group_name", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        course, group = attrs.get("course"), attrs.get("group")
        if course and course.tenant_id != tenant.id:
            raise serializers.ValidationError({"course": "Курс не найден."})
        if group and group.tenant_id != tenant.id:
            raise serializers.ValidationError({"group": "Группа не найдена."})
        if course and group and group.course_id != course.id:
            raise serializers.ValidationError({"group": "Группа не относится к этому курсу."})
        if group:
            attrs["course"] = None  # the group already says which course
        exists = MathAccess.objects.filter(
            tenant=tenant, course=attrs.get("course"), group=group
        ).exists()
        if exists:
            raise serializers.ValidationError({"detail": "Математика здесь уже включена."})
        return attrs
