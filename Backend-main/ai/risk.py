"""Ketish xavfi: how likely a student is to leave the centre, from data the centre already has.

The score is a transparent sum of five signals (weights below), not a model's guess:
attendance in the last 30 days, a streak of missed lessons, a drop against the previous
30 days, overdue invoices and missed homework. The language model only writes the next
action for an administrator, and only from a first name and these numbers.
"""

import json
from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from django.db.models import DecimalField, ExpressionWrapper, F, Min, Sum
from django.utils import timezone

from academics.models import Enrollment
from attendance.models import Attendance
from billing.models import Invoice
from homework.models import Homework, HomeworkSubmission
from students.models import Student, StudentGuardian

from .notebook import LANGUAGES as LANGUAGE_NAMES
from .parsing import clean_list, clean_number, clean_str

WINDOW_DAYS = 30

# Points per signal; they add up to 100.
WEIGHTS = {
    "attendance": 35,  # low attendance in the last 30 days
    "streak": 20,  # lessons missed in a row
    "drop": 15,  # attendance fell against the previous 30 days
    "debt": 20,  # unpaid invoices past their due date
    "homework": 10,  # homework not handed in
}
HIGH = 60
MEDIUM = 35

GOOD_ATTENDANCE = 0.9  # at or above: no attendance points
BAD_ATTENDANCE = 0.4  # at or below: all attendance points
MIN_MARKS = 2  # fewer marked lessons say nothing about attendance
STREAK_POINTS = {2: 10, 3: 15, 4: 20}
DROP_MIN = 0.1  # smaller changes are noise
DROP_FULL = 0.4
DEBT_POINTS = ((30, 20), (14, 14), (1, 8))  # (days overdue, points)
HOMEWORK_POINTS = {1: 4, 2: 7, 3: 10}

ATTENDED = {Attendance.Status.PRESENT, Attendance.Status.LATE}
HANDED_IN = {
    HomeworkSubmission.Status.SUBMITTED,
    HomeworkSubmission.Status.LATE,
    HomeworkSubmission.Status.GRADED,
    HomeworkSubmission.Status.RETURNED,
}
OPEN_INVOICE = {Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID, Invoice.Status.OVERDUE}
LANGUAGES = ("uz", "ru", "en")
LEVELS = ("high", "medium", "low")


# --- the formula (pure) -----------------------------------------------------------------------


def _ramp(value, start, full):
    """0 at start, 1 at full, linear in between (works for falling ranges too)."""
    if full == start:
        return 1.0
    return min(max((value - start) / (full - start), 0.0), 1.0)


def _stepped(value, steps):
    points = 0
    for threshold, award in sorted(steps.items()):
        if value >= threshold:
            points = award
    return points


def score_parts(signals):
    """Points per signal for one student's signals dict."""
    parts = dict.fromkeys(WEIGHTS, 0)
    rate, marks = signals.get("attendance_rate"), signals.get("marks", 0)
    if rate is not None and marks >= MIN_MARKS:
        parts["attendance"] = round(
            WEIGHTS["attendance"] * _ramp(rate, GOOD_ATTENDANCE, BAD_ATTENDANCE)
        )
        previous = signals.get("previous_rate")
        if previous is not None and signals.get("previous_marks", 0) >= MIN_MARKS:
            drop = previous - rate
            if drop >= DROP_MIN:
                parts["drop"] = round(WEIGHTS["drop"] * _ramp(drop, 0, DROP_FULL))
    parts["streak"] = _stepped(signals.get("absent_streak", 0), STREAK_POINTS)
    days = signals.get("overdue_days", 0)
    if signals.get("overdue_amount", 0) > 0:
        parts["debt"] = next((points for limit, points in DEBT_POINTS if days >= limit), 0)
    parts["homework"] = _stepped(signals.get("missed_homework", 0), HOMEWORK_POINTS)
    return parts


def risk_level(score):
    if score >= HIGH:
        return "high"
    if score >= MEDIUM:
        return "medium"
    return "low"


def score_student(signals):
    parts = score_parts(signals)
    score = min(sum(parts.values()), 100)
    return score, risk_level(score), parts


# --- words --------------------------------------------------------------------------------------

CURRENCY = {"uz": "so‘m", "ru": "сум", "en": "UZS"}

REASONS = {
    "attendance": {
        "uz": "Oxirgi 30 kunda davomat {rate}%",
        "ru": "Посещаемость за 30 дней — {rate}%",
        "en": "Attendance over 30 days is {rate}%",
    },
    "streak": {
        "uz": "Ketma-ket {n} ta dars qoldirdi",
        "ru": "Пропустил {n} занятия подряд",
        "en": "Missed {n} lessons in a row",
    },
    "drop": {
        "uz": "Davomat {before}% dan {now}% ga tushdi",
        "ru": "Посещаемость упала с {before}% до {now}%",
        "en": "Attendance fell from {before}% to {now}%",
    },
    "debt": {
        "uz": "{amount} {cur} qarz, {days} kun kechikkan",
        "ru": "Долг {amount} {cur}, просрочка {days} дн.",
        "en": "Owes {amount} {cur}, {days} days overdue",
    },
    "homework": {
        "uz": "{n} ta uy vazifasini topshirmagan",
        "ru": "Не сдал {n} домашн. задания",
        "en": "{n} homework tasks not handed in",
    },
}

ACTIONS = {
    "debt": {
        "uz": "Ota-onaga qo‘ng‘iroq qiling: qarzni bo‘lib to‘lash rejasini taklif qiling",
        "ru": "Позвоните родителям: предложите рассрочку по долгу",
        "en": "Call the parents: offer an instalment plan for the debt",
    },
    "streak": {
        "uz": "Bugun qo‘ng‘iroq qiling: sababini bilib, bepul qo‘shimcha dars taklif qiling",
        "ru": "Позвоните сегодня: узнайте причину и предложите бесплатное занятие по пропущенному",
        "en": "Call today: ask why and offer a free catch-up lesson",
    },
    "attendance": {
        "uz": "O‘qituvchi bilan gaplashing va o‘quvchi bilan shaxsiy suhbat o‘tkazing",
        "ru": "Обсудите с учителем и проведите личную беседу с учеником",
        "en": "Talk to the teacher and have a one-to-one chat with the student",
    },
    "drop": {
        "uz": "Ota-onaga yozing: davomat pasayganini aytib, jadvalni moslashtirishni taklif qiling",
        "ru": "Напишите родителям о спаде посещаемости и предложите сменить время занятий",
        "en": "Message the parents about the drop and offer a better lesson time",
    },
    "homework": {
        "uz": "O‘qituvchi bilan kelishib, qo‘shimcha konsultatsiya belgilang",
        "ru": "Договоритесь с учителем о дополнительной консультации",
        "en": "Arrange an extra consultation with the teacher",
    },
    "none": {
        "uz": "Hozircha harakat shart emas",
        "ru": "Пока действий не нужно",
        "en": "No action needed for now",
    },
}

LABELS = {
    "attendance": {"uz": "past davomat", "ru": "низкая посещаемость", "en": "low attendance"},
    "streak": {"uz": "ketma-ket qoldirishlar", "ru": "пропуски подряд", "en": "missed streaks"},
    "drop": {"uz": "davomat pasayishi", "ru": "спад посещаемости", "en": "falling attendance"},
    "debt": {"uz": "qarzdorlik", "ru": "долги", "en": "unpaid invoices"},
    "homework": {"uz": "uy vazifalari", "ru": "несданные ДЗ", "en": "missed homework"},
}

SUMMARY = {
    "uz": "{high} nafar o‘quvchi yuqori, {medium} nafar o‘rta xavfda. Asosiy sabab: {reason}.",
    "ru": "Высокий риск у {high}, средний — у {medium} учеников. Главная причина: {reason}.",
    "en": "{high} students at high risk, {medium} at medium. Main reason: {reason}.",
}
SUMMARY_CALM = {
    "uz": "Hozircha ketish xavfi yuqori o‘quvchilar yo‘q.",
    "ru": "Сейчас учеников с высоким риском ухода нет.",
    "en": "No students at high risk of leaving right now.",
}


def _money(amount):
    return f"{int(Decimal(amount)):,}".replace(",", " ")


def _pct(rate):
    return round((rate or 0) * 100)


def reasons(signals, parts, language):
    """Reason lines, biggest contribution first."""
    lines = []
    for code, points in sorted(parts.items(), key=lambda item: -item[1]):
        if points <= 0:
            continue
        template = REASONS[code][language]
        text = template.format(
            rate=_pct(signals.get("attendance_rate")),
            n=signals.get("absent_streak") if code == "streak" else signals.get("missed_homework"),
            before=_pct(signals.get("previous_rate")),
            now=_pct(signals.get("attendance_rate")),
            amount=_money(signals.get("overdue_amount", 0)),
            cur=CURRENCY[language],
            days=signals.get("overdue_days", 0),
        )
        lines.append({"code": code, "points": points, "text": text})
    return lines


# Which signal the administrator acts on first: the most urgent, not the heaviest.
ACTION_PRIORITY = ("streak", "debt", "drop", "attendance", "homework")


def template_action(parts, language):
    code = next((code for code in ACTION_PRIORITY if parts.get(code, 0) > 0), "none")
    return ACTIONS[code][language]


def template_summary(rows, language):
    high = sum(1 for row in rows if row["level"] == "high")
    medium = sum(1 for row in rows if row["level"] == "medium")
    if not high and not medium:
        return SUMMARY_CALM[language]
    totals = defaultdict(int)
    for row in rows:
        if row["level"] != "low":
            for code, points in row["parts"].items():
                totals[code] += points
    reason = max(totals.items(), key=lambda item: item[1])[0]
    return SUMMARY[language].format(high=high, medium=medium, reason=LABELS[reason][language])


# --- collecting the signals (fixed number of queries) ------------------------------------------


def _attendance_signals(rows, now):
    """rows: [(status, starts_at)] newest first, for one student over 60 days."""
    border = now - timedelta(days=WINDOW_DAYS)
    recent = [status for status, starts in rows if starts >= border and status != "excused"]
    older = [status for status, starts in rows if starts < border and status != "excused"]
    streak = 0
    for status, _starts in rows:
        if status == Attendance.Status.EXCUSED:
            continue
        if status != Attendance.Status.ABSENT:
            break
        streak += 1

    def rate(items):
        return (sum(1 for item in items if item in ATTENDED) / len(items)) if items else None

    return {
        "attendance_rate": rate(recent),
        "marks": len(recent),
        "previous_rate": rate(older),
        "previous_marks": len(older),
        "absent_streak": streak,
    }


def collect(tenant, *, teacher=None, now=None):
    """Signals for every active student (of the teacher's groups when teacher is given)."""
    now = now or timezone.now()
    enrollments = Enrollment.objects.filter(
        tenant=tenant,
        status=Enrollment.Status.ACTIVE,
        student__status=Student.Status.ACTIVE,
    )
    if teacher is not None:
        enrollments = enrollments.filter(group__teacher=teacher)
    groups_of = defaultdict(list)
    group_ids = defaultdict(set)
    students = {}
    for row in enrollments.values(
        "student_id", "student__full_name", "student__phone", "group_id", "group__name"
    ):
        sid = row["student_id"]
        students[sid] = {
            "id": sid,
            "name": row["student__full_name"],
            "phone": row["student__phone"],
        }
        groups_of[sid].append(row["group__name"])
        group_ids[sid].add(row["group_id"])
    if not students:
        return []
    ids = list(students)

    marks = defaultdict(list)
    for sid, status, starts in (
        Attendance.objects.filter(
            tenant=tenant,
            student_id__in=ids,
            lesson__starts_at__gte=now - timedelta(days=2 * WINDOW_DAYS),
            lesson__starts_at__lte=now,
        )
        .order_by("student_id", "-lesson__starts_at")
        .values_list("student_id", "status", "lesson__starts_at")
    ):
        marks[sid].append((status, starts))

    debt = {}
    owed = ExpressionWrapper(
        F("amount") - F("paid_amount"), output_field=DecimalField(max_digits=14, decimal_places=2)
    )
    for row in (
        Invoice.objects.filter(
            tenant=tenant, student_id__in=ids, status__in=OPEN_INVOICE, due_at__lt=now
        )
        .values("student_id")
        .annotate(amount=Sum(owed), oldest=Min("due_at"))
    ):
        if row["amount"] and row["amount"] > 0:
            debt[row["student_id"]] = (row["amount"], max((now - row["oldest"]).days, 1))

    all_groups = set().union(*group_ids.values())
    homework_by_group = defaultdict(set)
    for hid, gid in Homework.objects.filter(
        tenant=tenant,
        group_id__in=all_groups,
        is_published=True,
        due_at__gte=now - timedelta(days=WINDOW_DAYS),
        due_at__lt=now,
    ).values_list("id", "group_id"):
        homework_by_group[gid].add(hid)
    due_ids = set().union(*homework_by_group.values()) if homework_by_group else set()
    handed = defaultdict(set)
    if due_ids:
        for sid, hid in HomeworkSubmission.objects.filter(
            tenant=tenant, student_id__in=ids, homework_id__in=due_ids, status__in=HANDED_IN
        ).values_list("student_id", "homework_id"):
            handed[sid].add(hid)

    guardians = {}
    for sid, phone, name in (
        StudentGuardian.objects.filter(tenant=tenant, student_id__in=ids)
        .order_by("student_id", "-is_primary", "created_at")
        .values_list("student_id", "guardian__phone", "guardian__full_name")
    ):
        guardians.setdefault(sid, (phone, name))

    result = []
    for sid, info in students.items():
        due = set().union(*(homework_by_group[g] for g in group_ids[sid]))
        amount, days = debt.get(sid, (Decimal("0"), 0))
        signals = {
            **_attendance_signals(marks[sid], now),
            "overdue_amount": amount,
            "overdue_days": days,
            "missed_homework": len(due - handed[sid]),
        }
        guardian_phone, guardian_name = guardians.get(sid, (None, None))
        result.append(
            {
                **info,
                "phone": info["phone"] or guardian_phone,
                "guardian_name": guardian_name,
                "groups": sorted(set(groups_of[sid])),
                "signals": signals,
            }
        )
    return result


# --- ranking and the AI step ----------------------------------------------------------------------


def rank(students, language):
    rows = []
    for student in students:
        score, level, parts = score_student(student["signals"])
        rows.append(
            {
                **student,
                "score": score,
                "level": level,
                "parts": parts,
                "reasons": reasons(student["signals"], parts, language),
                "action": template_action(parts, language),
                "action_source": "template",
            }
        )
    rows.sort(key=lambda row: (-row["score"], row["name"]))
    return rows


def first_name(full_name):
    return (full_name or "").split()[0] if (full_name or "").split() else "—"


AI_TOP = 10

SYSTEM_PROMPT = """You advise the administrator of a private education centre in Uzbekistan
on keeping students from leaving. For each student you get a first name, a risk score and
the numbers behind it. Write ONE concrete next action per student for the administrator
(who to call, what to offer, when), max 160 characters, in {language}. Base it only on the
numbers; do not invent facts. Then write a 1-2 sentence summary for the centre owner.
Return ONLY JSON: {{"actions": [{{"i": int, "action": str}}], "summary": str}}"""


def ai_payload(rows):
    """What the model sees: first name and numbers only — no surname, phone or group."""
    items = []
    for index, row in enumerate(rows[:AI_TOP]):
        signals = row["signals"]
        items.append(
            {
                "i": index,
                "name": first_name(row["name"]),
                "risk": row["score"],
                "level": row["level"],
                "attendance_30d_pct": _pct(signals["attendance_rate"])
                if signals["attendance_rate"] is not None
                else None,
                "attendance_prev_30d_pct": _pct(signals["previous_rate"])
                if signals["previous_rate"] is not None
                else None,
                "missed_in_a_row": signals["absent_streak"],
                "overdue_sum": int(signals["overdue_amount"]),
                "overdue_days": signals["overdue_days"],
                "missed_homework": signals["missed_homework"],
            }
        )
    return items


def build_prompt(rows, language):
    system = SYSTEM_PROMPT.format(language=LANGUAGE_NAMES[language])
    prompt = "<students>\n" + json.dumps(ai_payload(rows), ensure_ascii=False) + "\n</students>"
    return prompt, system


def demo_answer(rows, language):
    return {
        "actions": [
            {"i": index, "action": row["action"]} for index, row in enumerate(rows[:AI_TOP])
        ],
        "summary": template_summary(rows, language),
    }


def apply_ai(rows, data, language):
    """Merge the model's actions into the top rows; keep templates where it said nothing."""
    data = data if isinstance(data, dict) else {}

    def item(raw):
        if not isinstance(raw, dict):
            return None
        index = clean_number(raw.get("i"), 0, AI_TOP - 1, None)
        action = clean_str(raw.get("action"), 200)
        return (int(index), action) if index is not None and action else None

    for index, action in clean_list(data.get("actions"), AI_TOP, item):
        if index < len(rows) and rows[index]["level"] != "low":
            rows[index]["action"] = action
            rows[index]["action_source"] = "ai"
    return clean_str(data.get("summary"), 400) or template_summary(rows, language)


def public_row(row):
    """A ranked row as the API returns it (Decimal → str, internal points kept per signal)."""
    signals = row["signals"]
    return {
        "id": str(row["id"]),
        "name": row["name"],
        "phone": row["phone"],
        "guardian_name": row["guardian_name"],
        "groups": row["groups"],
        "score": row["score"],
        "level": row["level"],
        "reasons": [{"code": item["code"], "text": item["text"]} for item in row["reasons"]],
        "action": row["action"],
        "action_source": row["action_source"],
        "signals": {
            "attendance_pct": None
            if signals["attendance_rate"] is None
            else _pct(signals["attendance_rate"]),
            "previous_attendance_pct": None
            if signals["previous_rate"] is None
            else _pct(signals["previous_rate"]),
            "absent_streak": signals["absent_streak"],
            "overdue_amount": str(signals["overdue_amount"]),
            "overdue_days": signals["overdue_days"],
            "missed_homework": signals["missed_homework"],
        },
        "points": row["parts"],
    }
