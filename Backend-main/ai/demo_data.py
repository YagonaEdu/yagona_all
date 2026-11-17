"""Demo data for Yagona AI: students with a clear churn picture and a math homework.

Idempotent: students are found by phone, attendance and invoices are not duplicated.
Used by `seed_demo` and by `manage.py seed_ai_demo` on an existing database.
"""

from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.utils import timezone

from academics.models import Enrollment, Group, Room
from attendance.models import Attendance
from billing.models import Invoice
from billing.services import create_invoice
from homework.models import Homework
from scheduling.models import Lesson
from students.models import Student

from .risk import WINDOW_DAYS

P, A = Attendance.Status.PRESENT, Attendance.Status.ABSENT

# name, phone, share present (previous 30 days, last 30 days), absences at the end, debt, days
PROFILES = [
    ("Jasur Toshmatov", "+998711009001", 1.0, 0.35, 4, Decimal("1200000"), 35),
    ("Malika Yusupova", "+998711009002", 0.85, 0.3, 3, Decimal("800000"), 20),
    ("Sherzod Aliyev", "+998711009003", 0.9, 0.65, 1, Decimal("0"), 0),
    ("Kamola Nazarova", "+998711009004", 0.9, 0.7, 0, Decimal("600000"), 16),
]
MIN_LESSONS = 6


def _pick_group(tenant, teacher=None):
    groups = Group.objects.filter(tenant=tenant, teacher__isnull=False).order_by("created_at")
    if teacher is not None:
        groups = groups.filter(teacher=teacher)
    preferred = groups.filter(name__icontains="math").first()
    return preferred or groups.first()


def _ensure_lessons(group, now):
    """At least MIN_LESSONS completed lessons in each of the two 30-day windows."""
    room = Room.objects.filter(tenant=group.tenant).order_by("created_at").first()
    if room is None:
        room = Room.objects.create(tenant=group.tenant, name="Room 1", capacity=12)
    windows = [(now - timedelta(days=2 * WINDOW_DAYS), now - timedelta(days=WINDOW_DAYS))]
    windows.append((now - timedelta(days=WINDOW_DAYS), now - timedelta(hours=2)))
    for start, end in windows:
        existing = Lesson.objects.filter(group=group, starts_at__gte=start, starts_at__lt=end)
        missing = MIN_LESSONS - existing.count()
        span = (end - start) / (MIN_LESSONS + 1)
        for index in range(max(missing, 0)):
            begins = (start + span * (index + 1)).replace(minute=0, second=0, microsecond=0)
            Lesson.objects.create(
                tenant=group.tenant,
                group=group,
                teacher=group.teacher,
                room=room,
                starts_at=begins,
                ends_at=begins + timedelta(minutes=90),
                status=Lesson.Status.COMPLETED,
            )
    return list(
        Lesson.objects.filter(
            group=group, starts_at__gte=now - timedelta(days=2 * WINDOW_DAYS), starts_at__lt=now
        )
        .exclude(status=Lesson.Status.CANCELLED)
        .order_by("starts_at")
    )


def _pattern(count, share, tail_absent):
    """count marks: `share` of them present, spread evenly, then tail_absent absences."""
    tail = min(tail_absent, count)
    body = count - tail
    present = round(body * share)
    marks = []
    for index in range(body):
        # present when the running quota of present marks steps up at this lesson
        stepped = (index + 1) * present // body > index * present // body
        marks.append(P if stepped else A)
    return marks + [A] * tail


@transaction.atomic
def seed_ai_demo(tenant, *, teacher=None, actor=None, now=None, with_homework=True):
    now = now or timezone.now()
    group = _pick_group(tenant, teacher)
    if group is None:
        return None
    lessons = _ensure_lessons(group, now)
    border = now - timedelta(days=WINDOW_DAYS)
    older = [lesson for lesson in lessons if lesson.starts_at < border]
    recent = [lesson for lesson in lessons if lesson.starts_at >= border]

    for name, phone, before, after, tail, debt, days in PROFILES:
        student, _ = Student.objects.get_or_create(
            tenant=tenant, phone=phone, defaults={"full_name": name}
        )
        Enrollment.objects.get_or_create(
            tenant=tenant,
            student=student,
            group=group,
            defaults={"joined_at": (now - timedelta(days=75)).date()},
        )
        marks = list(zip(older, _pattern(len(older), before, 0), strict=True))
        marks += list(zip(recent, _pattern(len(recent), after, tail), strict=True))
        for lesson, status in marks:
            Attendance.objects.update_or_create(
                tenant=tenant,
                lesson=lesson,
                student=student,
                defaults={"status": status, "marked_by": actor},
            )
        if debt and not Invoice.objects.filter(tenant=tenant, student=student).exists():
            create_invoice(
                tenant=tenant,
                student=student,
                amount=debt,
                due_at=now - timedelta(days=days),
                description="Oylik to‘lov",
            )

    if not with_homework:
        return group
    Homework.objects.get_or_create(
        tenant=tenant,
        group=group,
        title="Chiziqli tenglamalar",
        defaults={
            "description": "3x − 7 = 2x + 5 tenglamani yeching va javobni tekshiring.",
            "due_at": now + timedelta(days=2),
            "max_score": 5,
            "is_published": True,
            "published_at": now,
            "created_by": actor or group.teacher.user,
        },
    )
    return group
