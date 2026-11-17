"""The student's study profile for Yagona AI: what the tutor needs to analyse the student.

Only the student's own study data: courses, open homework (with its task text and deadline),
recent grades with the teacher's feedback, averages per subject, vocabulary exam results,
attendance and the mistakes found in notebook checks. No phone, surname, payments or other
students. Facts are counted here; the model only explains them.
"""

from collections import defaultdict
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from academics.models import Group
from attendance.models import Attendance
from homework.models import Homework, HomeworkSubmission
from vocab.models import VocabAttempt
from vocab.services import active_group_ids

from . import notebook
from .models import NotebookCheck

HANDED = {
    HomeworkSubmission.Status.SUBMITTED,
    HomeworkSubmission.Status.LATE,
    HomeworkSubmission.Status.GRADED,
    HomeworkSubmission.Status.RETURNED,
}
RECENT_DAYS = 60


def _date(value):
    return value.date().isoformat() if value else None


def _pct(score, max_score):
    if score is None or not max_score:
        return None
    return round(100 * score / max_score)


def _check_score(check):
    value = check.final_score if check.final_score is not None else check.ai_score
    return float(value) if value is not None else None


def student_profile(student, *, now=None):
    now = now or timezone.now()
    since = now - timedelta(days=RECENT_DAYS)
    group_ids = list(active_group_ids(student))
    groups = {
        group.id: group.course.name
        for group in Group.objects.filter(id__in=group_ids).select_related("course")
    }

    handed = HomeworkSubmission.objects.filter(student=student, status__in=HANDED)
    open_homework = [
        {
            "title": hw.title[:120],
            "subject": groups.get(hw.group_id, ""),
            "task": hw.description[:400],
            "due": _date(hw.due_at),
            "overdue": bool(hw.due_at and hw.due_at < now),
            "max_score": hw.max_score,
        }
        for hw in Homework.objects.filter(
            tenant=student.tenant, group_id__in=group_ids, is_published=True
        )
        .filter(Q(due_at__isnull=True) | Q(due_at__gte=now - timedelta(days=21)))
        .exclude(id__in=handed.values("homework_id"))
        .order_by("due_at")[:6]
    ]

    graded = list(
        HomeworkSubmission.objects.filter(
            student=student, score__isnull=False, homework__due_at__gte=since
        )
        .select_related("homework")
        .order_by("-submitted_at")[:30]
    )
    recent_grades = [
        {
            "title": sub.homework.title[:120],
            "subject": groups.get(sub.homework.group_id, ""),
            "score": sub.score,
            "max_score": sub.homework.max_score,
            "percent": _pct(sub.score, sub.homework.max_score),
            "late": sub.status == HomeworkSubmission.Status.LATE,
            "teacher_feedback": sub.feedback[:200],
            "date": _date(sub.submitted_at),
        }
        for sub in graded[:6]
    ]
    by_subject = defaultdict(list)
    for sub in graded:
        percent = _pct(sub.score, sub.homework.max_score)
        if percent is not None:
            by_subject[groups.get(sub.homework.group_id, "") or "—"].append(percent)
    averages = {
        subject: {"average_percent": round(sum(values) / len(values)), "grades": len(values)}
        for subject, values in by_subject.items()
    }

    exams = [
        {
            "title": attempt.exam.title[:120],
            "percent": attempt.score_percent,
            "correct": attempt.correct_count,
            "total": attempt.total,
            "date": _date(attempt.finished_at),
        }
        for attempt in VocabAttempt.objects.filter(student=student, finished_at__gte=since)
        .select_related("exam")
        .order_by("-finished_at")[:4]
    ]

    marks = list(
        Attendance.objects.filter(
            student=student, lesson__starts_at__gte=now - timedelta(days=30)
        ).values_list("status", flat=True)
    )
    # "attended" already includes the late arrivals; "absent" + "excused" are the missed ones.
    attendance = {
        "lessons": len(marks),
        "attended": sum(status in ("present", "late") for status in marks),
        "of_them_late": marks.count("late"),
        "missed": marks.count("absent"),
        "missed_excused": marks.count("excused"),
    }

    checks = [
        {
            "topic": check.topic[:80],
            "score": _check_score(check),
            "max_score": float(check.max_score),
            "date": _date(check.created_at),
        }
        for check in NotebookCheck.objects.filter(student=student, created_at__gte=since).order_by(
            "-created_at"
        )[:4]
    ]
    weak = [
        {
            "topic": row["topic"],
            "mistakes": row["count"],
            "types": [item["type"] for item in row["types"]],
        }
        for row in notebook.weak_topics(student, limit=5)
        if row["topic"] and row["topic"] != "—"
    ]

    return {
        "today": now.date().isoformat(),
        "subjects": sorted(set(groups.values())),
        "open_homework": open_homework,
        "homework_waiting_for_grade": handed.filter(score__isnull=True).count(),
        "recent_grades": recent_grades,
        "average_by_subject": averages,
        "vocab_exams": exams,
        "attendance_last_30_days": attendance,
        "notebook_checks": checks,
        "weak_topics": weak,
    }
