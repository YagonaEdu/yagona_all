"""AI-hisobot: a short weekly report about a student for the parents (Telegram).

Facts come from the centre's own data (attendance, graded homework, AI checks, weak
topics). The model only turns them into a warm message of at most 600 characters; it gets
the first name and numbers, never a surname, phone or the parents' names.
"""

import json
from datetime import timedelta
from types import SimpleNamespace

from django.db.models import Count, Q
from django.utils import timezone

from attendance.models import Attendance
from homework.models import HomeworkSubmission
from notifications.models import NotificationContact
from notifications.services import queue_notification
from students.models import Student, StudentGuardian

from . import notebook, service
from .models import NotebookCheck
from .parsing import clean_str
from .risk import first_name

MAX_CHARS = 600
DAYS = 7
LANGUAGES = ("uz", "ru", "en")


def facts(student, *, now=None, days=DAYS):
    """What happened this week, as plain numbers and short titles."""
    now = now or timezone.now()
    since = now - timedelta(days=days)
    marks = Attendance.objects.filter(
        tenant_id=student.tenant_id,
        student=student,
        lesson__starts_at__gte=since,
        lesson__starts_at__lte=now,
    ).aggregate(
        total=Count("id"),
        present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
        late=Count("id", filter=Q(status=Attendance.Status.LATE)),
        absent=Count("id", filter=Q(status=Attendance.Status.ABSENT)),
    )
    grades = [
        {"title": title[:60], "score": score, "max": max_score}
        for title, score, max_score in HomeworkSubmission.objects.filter(
            tenant_id=student.tenant_id,
            student=student,
            status=HomeworkSubmission.Status.GRADED,
            graded_at__gte=since,
        )
        .order_by("-graded_at")
        .values_list("homework__title", "score", "homework__max_score")[:5]
    ]
    checks = [
        {
            "topic": topic[:60],
            "score": float(final if final is not None else ai),
            "max": float(max_score),
        }
        for topic, final, ai, max_score in NotebookCheck.objects.filter(
            tenant_id=student.tenant_id, student=student, created_at__gte=since
        )
        .order_by("-created_at")
        .values_list("topic", "final_score", "ai_score", "max_score")[:5]
        if final is not None or ai is not None
    ]
    weak = [item["topic"] for item in notebook.weak_topics(student, limit=3) if item["topic"]]
    return {
        "name": first_name(student.full_name),
        "days": days,
        "lessons": marks["total"],
        "present": marks["present"],
        "late": marks["late"],
        "absent": marks["absent"],
        "grades": grades,
        "checks": checks,
        "weak_topics": weak,
    }


# --- template (demo mode and fallback) ------------------------------------------------------

TEXT = {
    "uz": {
        "hello": "Assalomu alaykum! {name}ning haftalik hisoboti:",
        "attendance": "Davomat: {lessons} ta darsdan {came} tasiga qatnashdi.",
        "no_lessons": "Bu hafta dars bo‘lmadi.",
        "grades": "Baholar: {items}.",
        "weak": "E’tibor berish kerak: {topics}.",
        "tip": "Maslahat: uyda kuniga 15 daqiqa {focus} bo‘yicha birga mashq qiling.",
        "tip_plain": "Maslahat: farzandingizdan bugun nimani o‘rganganini so‘rang.",
        "bye": "Yagona — {centre}",
    },
    "ru": {
        "hello": "Здравствуйте! Недельный отчёт: {name}.",
        "attendance": "Посещаемость: {came} из {lessons} занятий.",
        "no_lessons": "На этой неделе занятий не было.",
        "grades": "Оценки: {items}.",
        "weak": "Стоит подтянуть: {topics}.",
        "tip": "Совет: 15 минут в день вместе повторите тему «{focus}».",
        "tip_plain": "Совет: спросите ребёнка, что нового он узнал сегодня.",
        "bye": "Yagona — {centre}",
    },
    "en": {
        "hello": "Hello! Weekly report for {name}:",
        "attendance": "Attendance: {came} of {lessons} lessons.",
        "no_lessons": "There were no lessons this week.",
        "grades": "Scores: {items}.",
        "weak": "Worth practising: {topics}.",
        "tip": "Tip: spend 15 minutes a day practising “{focus}” together.",
        "tip_plain": "Tip: ask your child what they learned today.",
        "bye": "Yagona — {centre}",
    },
}


def _num(value):
    value = float(value)
    return str(int(value)) if value.is_integer() else f"{value:.1f}"


def _score(item):
    return f"{_num(item['score'])}/{_num(item['max'])}" if item["max"] else _num(item["score"])


def template_report(data, language, centre=""):
    text = TEXT[language]
    lines = [text["hello"].format(name=data["name"])]
    if data["lessons"]:
        came = data["present"] + data["late"]
        lines.append(text["attendance"].format(lessons=data["lessons"], came=came))
    else:
        lines.append(text["no_lessons"])
    scored = [item for item in data["grades"] + data["checks"] if item["score"] is not None]
    if scored:
        items = ", ".join(
            f"{item.get('title') or item.get('topic')} — {_score(item)}" for item in scored[:3]
        )
        lines.append(text["grades"].format(items=items))
    if data["weak_topics"]:
        lines.append(text["weak"].format(topics=", ".join(data["weak_topics"][:2])))
        lines.append(text["tip"].format(focus=data["weak_topics"][0]))
    else:
        lines.append(text["tip_plain"])
    if centre:
        lines.append(text["bye"].format(centre=centre))
    return clean_str("\n".join(lines), MAX_CHARS)


# --- AI -------------------------------------------------------------------------------------

SYSTEM_PROMPT = """You write a short weekly message from an education centre in Uzbekistan
to a student's parents, in {language}. Warm, respectful, specific; no emojis overload (max 1).
Include: attendance this week, the scores given, one area to work on (from weak_topics if any)
and exactly ONE practical tip parents can do at home. Use only the facts given; never invent
scores, lessons or topics. If there were no lessons or scores, say so kindly.
At most {limit} characters including spaces. Sign as the centre "{centre}".
Return ONLY JSON: {{"text": str}}"""


def build_prompt(data, language, centre):
    system = SYSTEM_PROMPT.format(
        language=notebook.LANGUAGES[language], limit=MAX_CHARS - 40, centre=centre
    )
    prompt = "<facts>\n" + json.dumps(data, ensure_ascii=False) + "\n</facts>"
    return prompt, system


def generate(request, student, language, *, now=None):
    """(text, demo) for one student."""
    data = facts(student, now=now)
    centre = student.tenant.name
    prompt, system = build_prompt(data, language, centre)
    result = service.run(
        request,
        "parent_report",
        prompt,
        system,
        demo=lambda: {"text": template_report(data, language, centre)},
    )
    text = clean_str((result.data or {}).get("text"), MAX_CHARS)
    return (text or template_report(data, language, centre)), result.demo, data


# --- delivery -------------------------------------------------------------------------------


def contacts(student):
    """Verified Telegram contacts of the parents; the student's own when parents have none."""
    base = NotificationContact.objects.filter(
        tenant_id=student.tenant_id, is_active=True, is_verified=True
    )
    guardian_ids = StudentGuardian.objects.filter(
        tenant_id=student.tenant_id, student=student
    ).values("guardian_id")
    parents = list(base.filter(guardian_id__in=guardian_ids).select_related("guardian"))
    if parents:
        return parents
    return list(base.filter(student=student))


def recipient(contact):
    if contact.guardian_id:
        return {"kind": "parent", "name": contact.guardian.full_name}
    return {"kind": "student", "name": ""}


def deliver(student, text):
    found = contacts(student)
    return [queue_notification(contact=contact, body=text) for contact in found], found


def weekly(tenant, *, language=None, limit=200, now=None):
    """Celery body: a report for each active student who has a contact. Returns how many."""
    language = language if language in LANGUAGES else (tenant.language or "uz")[:2]
    language = language if language in LANGUAGES else "uz"
    request = SimpleNamespace(tenant=tenant, membership=None)
    with_contacts = (
        NotificationContact.objects.filter(tenant=tenant, is_active=True, is_verified=True)
        .exclude(student__isnull=True)
        .values("student_id")
    )
    via_parents = StudentGuardian.objects.filter(
        tenant=tenant,
        guardian__notification_contacts__is_active=True,
        guardian__notification_contacts__is_verified=True,
    ).values("student_id")
    students = (
        Student.objects.filter(tenant=tenant, status=Student.Status.ACTIVE)
        .filter(Q(id__in=with_contacts) | Q(id__in=via_parents))
        .select_related("tenant")
        .distinct()[:limit]
    )
    sent = 0
    for student in students:
        try:
            text, _demo, _data = generate(request, student, language, now=now)
        except service.AIServiceError:
            text = template_report(facts(student, now=now), language, tenant.name)
        messages, _ = deliver(student, text)
        sent += len(messages)
    return sent
