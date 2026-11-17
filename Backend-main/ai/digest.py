"""Weekly AI digests.

Owner: the centre's week against the previous one (students, money, attendance, churn
risk, weak topics) → 3 insights and 3 actions.
Student: what to repeat this week (vocabulary due for review, hard words, homework,
open vocabulary exams, weak topics) → a short plan with links into the cabinet.

Facts are counted here; the model only phrases them. Without a key templates are used.
"""

import json
from collections import Counter
from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.utils import timezone

from attendance.models import Attendance
from billing.models import Payment
from crm.models import Lead
from homework.models import Homework, HomeworkSubmission
from students.models import Student
from vocab.models import VocabAttempt, VocabExam, VocabList, VocabProgress, VocabWord
from vocab.services import active_group_ids, student_lists_q

from . import notebook, risk
from .models import MistakeRecord, NotebookCheck
from .parsing import clean_choice, clean_list, clean_str

LANGUAGES = ("uz", "ru", "en")
WEEK = timedelta(days=7)
HANDED = {
    HomeworkSubmission.Status.SUBMITTED,
    HomeworkSubmission.Status.LATE,
    HomeworkSubmission.Status.GRADED,
    HomeworkSubmission.Status.RETURNED,
}


def _pct(part, whole):
    return round(100 * part / whole) if whole else None


def _attendance(queryset):
    row = queryset.exclude(status=Attendance.Status.EXCUSED).aggregate(
        total=Count("id"),
        came=Count("id", filter=Q(status__in=[Attendance.Status.PRESENT, Attendance.Status.LATE])),
    )
    return _pct(row["came"], row["total"])


def _money(value):
    return int(value or Decimal("0"))


# --- owner ----------------------------------------------------------------------------------


def owner_facts(tenant, *, now=None):
    now = now or timezone.now()
    this, last = (now - WEEK, now), (now - 2 * WEEK, now - WEEK)

    def window(field, span):
        return {f"{field}__gte": span[0], f"{field}__lt": span[1]}

    students = Student.objects.filter(tenant=tenant)
    payments = Payment.objects.filter(tenant=tenant, status=Payment.Status.SUCCEEDED)
    attendance = Attendance.objects.filter(tenant=tenant)
    leads = Lead.objects.filter(tenant=tenant)
    ranked = risk.rank(risk.collect(tenant, now=now), "en")
    topics = Counter(
        MistakeRecord.objects.filter(tenant=tenant, created_at__gte=now - 4 * WEEK)
        .exclude(topic="")
        .values_list("topic", flat=True)
    )
    return {
        "active_students": students.filter(status=Student.Status.ACTIVE).count(),
        "new_students": students.filter(**window("created_at", this)).count(),
        "new_students_prev": students.filter(**window("created_at", last)).count(),
        "new_leads": leads.filter(**window("created_at", this)).count(),
        "new_leads_prev": leads.filter(**window("created_at", last)).count(),
        "payments": _money(
            payments.filter(**window("paid_at", this)).aggregate(s=Sum("amount"))["s"]
        ),
        "payments_prev": _money(
            payments.filter(**window("paid_at", last)).aggregate(s=Sum("amount"))["s"]
        ),
        "attendance_pct": _attendance(attendance.filter(**window("lesson__starts_at", this))),
        "attendance_pct_prev": _attendance(attendance.filter(**window("lesson__starts_at", last))),
        "overdue_total": sum(_money(row["signals"]["overdue_amount"]) for row in ranked),
        "risk_high": sum(1 for row in ranked if row["level"] == "high"),
        "risk_medium": sum(1 for row in ranked if row["level"] == "medium"),
        "ai_checks": NotebookCheck.objects.filter(
            tenant=tenant, **window("created_at", this)
        ).count(),
        "weak_topics": [topic for topic, _count in topics.most_common(3)],
        "currency": tenant.currency,
    }


OWNER_SYSTEM = """You write the weekly digest for the owner of a private education centre in
Uzbekistan, in {language}. Facts: this week vs the previous week. Write a one-line headline,
exactly 3 short insights (what changed and why it matters, with numbers) and exactly 3
concrete actions for next week (who does what). Use only the facts; never invent numbers.
Return ONLY JSON: {{"headline": str, "insights": [str, str, str], "actions": [str, str, str]}}"""

OWNER_TEXT = {
    "uz": {
        "headline": "Hafta yakuni: {students} faol o‘quvchi, {money} {cur} tushum.",
        "money": "Tushum {money} {cur} (o‘tgan hafta {prev}).",
        "attendance": "Davomat {now}% (o‘tgan hafta {prev}%).",
        "growth": "{students} yangi o‘quvchi va {leads} yangi lid.",
        "risk": "{high} o‘quvchi ketish xavfi yuqori — bugun qo‘ng‘iroq qiling.",
        "debt": "Qarzdorlik {money} {cur}: to‘lov eslatmalarini yuboring.",
        "topics": "O‘qituvchilar bilan «{topic}» mavzusini takrorlashni rejalashtiring.",
        "calm": "Ketish xavfi yuqori o‘quvchilar yo‘q — davomatni shu holatda saqlang.",
    },
    "ru": {
        "headline": "Итоги недели: {students} активных учеников, поступления {money} {cur}.",
        "money": "Поступления {money} {cur} (прошлая неделя — {prev}).",
        "attendance": "Посещаемость {now}% (прошлая неделя — {prev}%).",
        "growth": "{students} новых учеников и {leads} новых лидов.",
        "risk": "У {high} учеников высокий риск ухода — позвоните сегодня.",
        "debt": "Долги {money} {cur}: отправьте напоминания об оплате.",
        "topics": "Запланируйте с учителями повторение темы «{topic}».",
        "calm": "Учеников с высоким риском нет — удерживайте посещаемость.",
    },
    "en": {
        "headline": "Week in review: {students} active students, {money} {cur} collected.",
        "money": "Collected {money} {cur} (last week {prev}).",
        "attendance": "Attendance {now}% (last week {prev}%).",
        "growth": "{students} new students and {leads} new leads.",
        "risk": "{high} students at high risk of leaving — call them today.",
        "debt": "Overdue {money} {cur}: send payment reminders.",
        "topics": "Plan a review of “{topic}” with the teachers.",
        "calm": "No students at high risk — keep attendance where it is.",
    },
}


def _fmt(value):
    return f"{int(value):,}".replace(",", " ")


def owner_template(facts, language):
    text = OWNER_TEXT[language]
    cur = risk.CURRENCY[language] if facts["currency"] == "UZS" else facts["currency"]
    insights = [
        text["money"].format(
            money=_fmt(facts["payments"]), cur=cur, prev=_fmt(facts["payments_prev"])
        ),
        text["attendance"].format(
            now=facts["attendance_pct"] if facts["attendance_pct"] is not None else "—",
            prev=facts["attendance_pct_prev"] if facts["attendance_pct_prev"] is not None else "—",
        ),
        text["growth"].format(students=facts["new_students"], leads=facts["new_leads"]),
    ]
    actions = [text["risk"].format(high=facts["risk_high"]) if facts["risk_high"] else text["calm"]]
    if facts["overdue_total"]:
        actions.append(text["debt"].format(money=_fmt(facts["overdue_total"]), cur=cur))
    if facts["weak_topics"]:
        actions.append(text["topics"].format(topic=facts["weak_topics"][0]))
    return {
        "headline": text["headline"].format(
            students=facts["active_students"], money=_fmt(facts["payments"]), cur=cur
        ),
        "insights": insights,
        "actions": actions[:3],
    }


def owner_prompt(facts, language):
    system = OWNER_SYSTEM.format(language=notebook.LANGUAGES[language])
    return "<facts>\n" + json.dumps(facts, ensure_ascii=False) + "\n</facts>", system


def normalize_owner(raw, fallback):
    raw = raw if isinstance(raw, dict) else {}

    def line(value):
        return clean_str(value, 240)

    insights = clean_list(raw.get("insights"), 3, line)
    actions = clean_list(raw.get("actions"), 3, line)
    return {
        "headline": clean_str(raw.get("headline"), 200) or fallback["headline"],
        "insights": insights or fallback["insights"],
        "actions": actions or fallback["actions"],
    }


# --- student --------------------------------------------------------------------------------


def student_facts(student, *, now=None):
    now = now or timezone.now()
    lists = list(
        VocabList.objects.filter(tenant=student.tenant)
        .filter(student_lists_q(student))
        .annotate(word_count=Count("words"))
        .values("id", "title", "word_count")
    )
    progress = VocabProgress.objects.filter(
        student=student, word__list_id__in=[x["id"] for x in lists]
    )
    seen = dict(
        progress.values("word__list_id").annotate(n=Count("id")).values_list("word__list_id", "n")
    )
    due = dict(
        progress.filter(next_review_at__lte=now)
        .values("word__list_id")
        .annotate(n=Count("id"))
        .values_list("word__list_id", "n")
    )
    vocab = []
    for item in lists:
        to_repeat = due.get(item["id"], 0) + max(item["word_count"] - seen.get(item["id"], 0), 0)
        if to_repeat:
            vocab.append({"list": item["title"][:60], "words": to_repeat})
    vocab.sort(key=lambda row: -row["words"])
    hard_words = list(
        VocabWord.objects.filter(
            progress__student=student, progress__box=1, progress__last_reviewed_at__isnull=False
        ).values_list("term", flat=True)[:5]
    )

    group_ids = list(active_group_ids(student))
    homework = Homework.objects.filter(
        tenant=student.tenant, group_id__in=group_ids, is_published=True
    ).exclude(
        id__in=HomeworkSubmission.objects.filter(student=student, status__in=HANDED).values(
            "homework_id"
        )
    )
    pending = [
        {"title": title[:60], "overdue": bool(due_at and due_at < now)}
        for title, due_at in homework.filter(Q(due_at__isnull=True) | Q(due_at__gte=now - 2 * WEEK))
        .order_by("due_at")
        .values_list("title", "due_at")[:4]
    ]
    taken = VocabAttempt.objects.filter(student=student).values("exam_id")
    exams = [
        title[:60]
        for title in VocabExam.objects.filter(
            tenant=student.tenant, is_published=True, group_id__in=group_ids
        )
        .filter(Q(opens_at__isnull=True) | Q(opens_at__lte=now))
        .filter(Q(closes_at__isnull=True) | Q(closes_at__gt=now))
        .exclude(id__in=taken)
        .values_list("title", flat=True)[:3]
    ]
    weak = [row["topic"] for row in notebook.weak_topics(student, limit=3) if row["topic"]]
    attendance = _attendance(
        Attendance.objects.filter(student=student, lesson__starts_at__gte=now - WEEK)
    )
    return {
        "name": risk.first_name(student.full_name),
        "vocab": vocab[:3],
        "hard_words": hard_words,
        "homework": pending,
        "exams": exams,
        "weak_topics": weak,
        "attendance_pct": attendance,
    }


STUDENT_SYSTEM = """You are a friendly study coach for a student of an education centre in
Uzbekistan. Write in {language}, addressing the student by first name, warm and short.
Make a plan for THIS week of at most 4 steps, most important first: overdue homework,
open vocabulary exams, words due for review (name the list and count, mention hard words),
weak topics to practise. Each step: short title, one-sentence detail, and link — one of
"homework", "vocab", "exam", "math", "schedule". Use only the facts; never invent tasks.
Return ONLY JSON: {{"greeting": str, "steps": [{{"title": str, "detail": str, "link": str}}],
"motivation": str}}"""

LINKS = ("homework", "vocab", "exam", "math", "schedule")

STUDENT_TEXT = {
    "uz": {
        "greeting": "Salom, {name}! Bu haftaning rejasi:",
        "hw_title": "Uy vazifasini topshiring",
        "hw_detail": "«{title}»{late} — bugun yakunlang.",
        "late": " (muddati o‘tgan)",
        "exam_title": "Lug‘at imtihoni ochiq",
        "exam_detail": "«{title}» — tayyorlanib, topshiring.",
        "vocab_title": "So‘zlarni takrorlang",
        "vocab_detail": "«{list}»: {words} ta so‘z{hard}.",
        "hard": ", ayniqsa: {words}",
        "weak_title": "Zaif mavzuni mashq qiling",
        "weak_detail": "«{topic}» bo‘yicha 3 ta misol yeching.",
        "empty_title": "Hammasi joyida",
        "empty_detail": "Yangi so‘zlarni o‘rganishni davom ettiring.",
        "motivation": "Har kuni 15 daqiqa — va natija albatta bo‘ladi!",
    },
    "ru": {
        "greeting": "Привет, {name}! План на эту неделю:",
        "hw_title": "Сдайте домашнее задание",
        "hw_detail": "«{title}»{late} — закончите сегодня.",
        "late": " (срок прошёл)",
        "exam_title": "Открыт экзамен по словам",
        "exam_detail": "«{title}» — подготовьтесь и сдайте.",
        "vocab_title": "Повторите слова",
        "vocab_detail": "«{list}»: {words} слов{hard}.",
        "hard": ", особенно: {words}",
        "weak_title": "Потренируйте слабую тему",
        "weak_detail": "Решите 3 примера по теме «{topic}».",
        "empty_title": "Всё в порядке",
        "empty_detail": "Продолжайте учить новые слова.",
        "motivation": "15 минут в день — и результат обязательно будет!",
    },
    "en": {
        "greeting": "Hi {name}! Your plan for this week:",
        "hw_title": "Hand in your homework",
        "hw_detail": "“{title}”{late} — finish it today.",
        "late": " (overdue)",
        "exam_title": "Vocabulary exam is open",
        "exam_detail": "“{title}” — get ready and take it.",
        "vocab_title": "Review your words",
        "vocab_detail": "“{list}”: {words} words{hard}.",
        "hard": ", especially: {words}",
        "weak_title": "Practise a weak topic",
        "weak_detail": "Solve 3 examples on “{topic}”.",
        "empty_title": "All good",
        "empty_detail": "Keep learning new words.",
        "motivation": "15 minutes a day and the results will come!",
    },
}


def student_template(facts, language):
    text = STUDENT_TEXT[language]
    steps = []
    for item in facts["homework"][:2]:
        steps.append(
            {
                "title": text["hw_title"],
                "detail": text["hw_detail"].format(
                    title=item["title"], late=text["late"] if item["overdue"] else ""
                ),
                "link": "homework",
            }
        )
    for title in facts["exams"][:1]:
        steps.append(
            {
                "title": text["exam_title"],
                "detail": text["exam_detail"].format(title=title),
                "link": "exam",
            }
        )
    if facts["vocab"]:
        top = facts["vocab"][0]
        hard = (
            text["hard"].format(words=", ".join(facts["hard_words"][:3]))
            if facts["hard_words"]
            else ""
        )
        steps.append(
            {
                "title": text["vocab_title"],
                "detail": text["vocab_detail"].format(
                    list=top["list"], words=top["words"], hard=hard
                ),
                "link": "vocab",
            }
        )
    if facts["weak_topics"]:
        steps.append(
            {
                "title": text["weak_title"],
                "detail": text["weak_detail"].format(topic=facts["weak_topics"][0]),
                "link": "math",
            }
        )
    if not steps:
        steps.append(
            {"title": text["empty_title"], "detail": text["empty_detail"], "link": "vocab"}
        )
    return {
        "greeting": text["greeting"].format(name=facts["name"]),
        "steps": steps[:4],
        "motivation": text["motivation"],
    }


def student_prompt(facts, language):
    system = STUDENT_SYSTEM.format(language=notebook.LANGUAGES[language])
    return "<facts>\n" + json.dumps(facts, ensure_ascii=False) + "\n</facts>", system


def normalize_student(raw, fallback):
    raw = raw if isinstance(raw, dict) else {}

    def step(item):
        if not isinstance(item, dict):
            return None
        title = clean_str(item.get("title"), 80)
        if not title:
            return None
        return {
            "title": title,
            "detail": clean_str(item.get("detail"), 220),
            "link": clean_choice(item.get("link"), LINKS, "vocab"),
        }

    return {
        "greeting": clean_str(raw.get("greeting"), 160) or fallback["greeting"],
        "steps": clean_list(raw.get("steps"), 4, step) or fallback["steps"],
        "motivation": clean_str(raw.get("motivation"), 200) or fallback["motivation"],
    }
