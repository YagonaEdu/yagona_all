"""Business rules of the maths module: access, progress, checking, quizzes, summary."""

from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone

from academics.models import Group
from students.services import active_group_ids

from . import checking
from .checking import Verdict
from .models import (
    ExerciseAttempt,
    LessonProgress,
    MathAccess,
    MathExercise,
    MathLesson,
    QuizAttempt,
)

LANGUAGES = ("ru", "uz", "en")
FALLBACK = "ru"
# Wrong tries after which practice shows the answer and the explanation by itself.
REVEAL_AFTER = 2
# A time ping can add at most this much (the client pings every ~30 s while a lesson is open).
MAX_TIME_PING = 120
Progress = LessonProgress.Status
Purpose = MathExercise.Purpose


# --- language --------------------------------------------------------------------


def pick_language(request):
    lang = (request.query_params.get("lang") or "").lower()[:2]
    if lang not in LANGUAGES:
        lang = (request.headers.get("Accept-Language") or "").lower()[:2]
    return lang if lang in LANGUAGES else FALLBACK


def text(value, lang):
    """One language out of {"ru": ..., "uz": ...}; plain strings pass through."""
    if isinstance(value, str):
        return value
    if not isinstance(value, dict) or not value:
        return ""
    return value.get(lang) or value.get(FALLBACK) or next(iter(value.values()), "")


# --- access ----------------------------------------------------------------------


def student_has_access(student):
    group_ids = list(active_group_ids(student))
    course_ids = Group.objects.filter(id__in=group_ids).values_list("course_id", flat=True)
    return MathAccess.objects.filter(
        Q(course__isnull=True, group__isnull=True)
        | Q(group_id__in=group_ids)
        | Q(group__isnull=True, course_id__in=course_ids),
        tenant=student.tenant,
    ).exists()


def published_lessons():
    return MathLesson.objects.filter(
        is_published=True, topic__is_published=True, topic__category__is_published=True
    ).select_related("topic", "topic__category")


def quiz_exercises(lesson):
    return lesson.exercises.filter(purpose=Purpose.QUIZ).order_by("order")


# --- progress --------------------------------------------------------------------


def open_lesson(*, student, lesson, now=None):
    now = now or timezone.now()
    progress, created = LessonProgress.objects.get_or_create(
        student=student,
        lesson=lesson,
        defaults={"tenant": student.tenant, "started_at": now, "last_opened_at": now},
    )
    if not created:
        LessonProgress.objects.filter(pk=progress.pk).update(last_opened_at=now)
        progress.last_opened_at = now
    return progress


def add_time(*, student, lesson, seconds):
    seconds = max(0, min(int(seconds), MAX_TIME_PING))
    progress = open_lesson(student=student, lesson=lesson)
    if seconds:
        LessonProgress.objects.filter(pk=progress.pk).update(
            time_spent_sec=F("time_spent_sec") + seconds
        )
        progress.refresh_from_db(fields=["time_spent_sec"])
    return progress


def complete_lesson(*, student, lesson, now=None):
    """Lessons with a quiz are completed by passing it; others by this call."""
    now = now or timezone.now()
    progress = open_lesson(student=student, lesson=lesson, now=now)
    if progress.status != Progress.COMPLETED:
        progress.status = Progress.COMPLETED
        progress.completed_at = now
        progress.save(update_fields=["status", "completed_at", "updated_at"])
    return progress


def _reveal(exercise, lang):
    return {
        "expected": checking.expected_text(exercise.kind, exercise.answer),
        "explanation": text(exercise.explanation, lang),
    }


def check_practice(*, student, exercise, given, give_up=False, lang=FALLBACK):
    """Checks one practice answer and records the attempt (unreadable answers are not recorded)."""
    if give_up:
        verdict = Verdict.WRONG
    else:
        verdict = checking.check(exercise.kind, exercise.answer, given, exercise.options)
    result = {"verdict": verdict, "correct": verdict == Verdict.CORRECT}
    if verdict == Verdict.INVALID:
        return result

    open_lesson(student=student, lesson=exercise.lesson)
    ExerciseAttempt.objects.create(
        tenant=student.tenant,
        student=student,
        exercise=exercise,
        lesson=exercise.lesson,
        given=(given or "")[:200],
        is_correct=verdict == Verdict.CORRECT,
        gave_up=give_up,
    )
    wrong_tries = ExerciseAttempt.objects.filter(
        student=student, exercise=exercise, is_correct=False
    ).count()
    if verdict == Verdict.CORRECT or give_up or wrong_tries >= REVEAL_AFTER:
        result.update(_reveal(exercise, lang))
    else:
        result["hint"] = text(exercise.hint, lang)
    result["wrong_tries"] = wrong_tries
    return result


@transaction.atomic
def grade_quiz(*, student, lesson, answers, lang=FALLBACK, now=None):
    """Grades the whole quiz at once; passing it completes the lesson."""
    now = now or timezone.now()
    exercises = list(quiz_exercises(lesson))
    rows, details = [], []
    for exercise in exercises:
        given = str(answers.get(str(exercise.id), "") or "")[:200]
        verdict = checking.check(exercise.kind, exercise.answer, given, exercise.options)
        correct = verdict == Verdict.CORRECT
        rows.append({"exercise": str(exercise.id), "given": given, "correct": correct})
        details.append(
            {
                "exercise": str(exercise.id),
                "given": given,
                "correct": correct,
                **_reveal(exercise, lang),
            }
        )
    total = len(rows)
    correct_count = sum(1 for row in rows if row["correct"])
    score = round(correct_count * 100 / total) if total else 0
    passed = score >= lesson.pass_score
    attempt = QuizAttempt.objects.create(
        tenant=student.tenant,
        student=student,
        lesson=lesson,
        score_percent=score,
        correct_count=correct_count,
        total=total,
        passed=passed,
        answers=rows,
    )
    progress = open_lesson(student=student, lesson=lesson, now=now)
    fields = []
    if progress.best_quiz_score is None or score > progress.best_quiz_score:
        progress.best_quiz_score = score
        fields.append("best_quiz_score")
    if passed and progress.status != Progress.COMPLETED:
        progress.status = Progress.COMPLETED
        progress.completed_at = now
        fields += ["status", "completed_at"]
    if fields:
        progress.save(update_fields=[*fields, "updated_at"])
    return attempt, details, progress


# --- summary ---------------------------------------------------------------------


def _local_dates(values, tz):
    return {value.astimezone(tz).date() for value in values if value}


def streak_days(student, now=None):
    """Days in a row (ending today or yesterday) with any practice, quiz or completed lesson."""
    now = now or timezone.now()
    tz = ZoneInfo(student.tenant.timezone or "Asia/Tashkent")
    since = now - timedelta(days=400)
    days = _local_dates(
        ExerciseAttempt.objects.filter(student=student, created_at__gte=since).values_list(
            "created_at", flat=True
        ),
        tz,
    )
    days |= _local_dates(
        QuizAttempt.objects.filter(student=student, created_at__gte=since).values_list(
            "created_at", flat=True
        ),
        tz,
    )
    days |= _local_dates(
        LessonProgress.objects.filter(student=student, completed_at__gte=since).values_list(
            "completed_at", flat=True
        ),
        tz,
    )
    day = now.astimezone(tz).date()
    if day not in days:
        day -= timedelta(days=1)
    count = 0
    while day in days:
        count += 1
        day -= timedelta(days=1)
    return count


def answer_totals(student):
    practice = ExerciseAttempt.objects.filter(student=student).aggregate(
        total=Count("id"), correct=Count("id", filter=Q(is_correct=True))
    )
    solved = {
        str(item)
        for item in ExerciseAttempt.objects.filter(student=student, is_correct=True).values_list(
            "exercise_id", flat=True
        )
    }
    quiz_total = quiz_correct = 0
    quizzes = QuizAttempt.objects.filter(student=student)
    for answers in quizzes.values_list("answers", flat=True):
        for row in answers:
            quiz_total += 1
            if row.get("correct"):
                quiz_correct += 1
                solved.add(str(row.get("exercise")))
    correct = practice["correct"] + quiz_correct
    total = practice["total"] + quiz_total
    return {
        "solved_exercises": len(solved),
        "correct_answers": correct,
        "wrong_answers": total - correct,
        "attempts": practice["total"] + quizzes.count(),
    }


def next_lesson(lessons, progress_by_lesson):
    """The lesson the student was last in, otherwise the first one not finished yet."""
    published = {lesson.id for lesson in lessons}
    open_ones = [
        item
        for item in progress_by_lesson.values()
        if item.status == Progress.IN_PROGRESS and item.lesson_id in published
    ]
    if open_ones:
        return max(open_ones, key=lambda item: item.last_opened_at).lesson
    for lesson in lessons:
        progress = progress_by_lesson.get(lesson.id)
        if progress is None or progress.status != Progress.COMPLETED:
            return lesson
    return None


def summary(student, now=None):
    lessons = list(published_lessons())
    published = {lesson.id for lesson in lessons}
    progress = {
        item.lesson_id: item
        for item in LessonProgress.objects.filter(student=student).select_related(
            "lesson", "lesson__topic"
        )
    }
    completed = sum(
        1
        for lesson_id, item in progress.items()
        if item.status == Progress.COMPLETED and lesson_id in published
    )
    recent = sorted(
        (item for item in progress.values() if item.lesson_id in published),
        key=lambda item: item.last_opened_at,
        reverse=True,
    )[:5]
    time_spent = sum(item.time_spent_sec for item in progress.values())
    return {
        "lessons_total": len(lessons),
        "lessons_completed": completed,
        "progress_percent": round(completed * 100 / len(lessons)) if lessons else 0,
        "streak_days": streak_days(student, now),
        "time_spent_sec": time_spent,
        "next_lesson": next_lesson(lessons, progress),
        "recent": recent,
        **answer_totals(student),
    }


# --- staff view ------------------------------------------------------------------


def group_progress(group):
    """Per student of a group: lessons completed, answers and last activity."""
    from students.models import Student

    students = Student.objects.filter(
        tenant=group.tenant, enrollments__group=group, enrollments__status="active"
    ).distinct()
    rows = []
    for student in students.order_by("full_name"):
        progress = LessonProgress.objects.filter(student=student)
        last = progress.order_by("-last_opened_at").values_list("last_opened_at", flat=True).first()
        rows.append(
            {
                "student_id": student.id,
                "full_name": student.full_name,
                "lessons_completed": progress.filter(status=Progress.COMPLETED).count(),
                "time_spent_sec": progress.aggregate(total=Sum("time_spent_sec"))["total"] or 0,
                "last_activity_at": last,
                **answer_totals(student),
            }
        )
    return rows
