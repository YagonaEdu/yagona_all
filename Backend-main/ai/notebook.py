"""AI-tekshiruvchi: checking a photographed notebook page.

The photo is read once, sent to the model and dropped; only the normalised result is kept.
"""

from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Max
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import MistakeRecord
from .parsing import clean_choice, clean_list, clean_number, clean_str

MAX_IMAGE_BYTES = 8 * 1024 * 1024
VERDICTS = ("correct", "partial", "wrong", "unreadable")
MISTAKE_TYPES = tuple(MistakeRecord.Type.values)
LANGUAGES = {"uz": "Uzbek (Latin script)", "ru": "Russian", "en": "English"}
REVIEW_CONFIDENCE = 0.6
WEAK_TOPICS_DAYS = 60

_MAGIC = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
)


def sniff_image(data):
    """jpeg/png/webp by magic bytes, else None. The client's content type is not trusted."""
    for prefix, mime in _MAGIC:
        if data.startswith(prefix):
            return mime
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def read_image(upload):
    """Bytes and mime of an uploaded photo, or ValidationError (400)."""
    size = getattr(upload, "size", None)
    if size is not None and size > MAX_IMAGE_BYTES:
        raise ValidationError({"image": "Rasm 8 MB dan katta bo‘lmasin."})
    data = upload.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise ValidationError({"image": "Rasm 8 MB dan katta bo‘lmasin."})
    mime = sniff_image(data)
    if not data or mime is None:
        raise ValidationError({"image": "Faqat JPG, PNG yoki WEBP rasm yuklang."})
    return data, mime


def submission_image(submission):
    """The first image the student attached to a homework submission, or None."""
    for item in submission.files.all().order_by("created_at"):
        if item.size and item.size > MAX_IMAGE_BYTES:
            continue
        try:
            with item.file.open("rb") as handle:
                data = handle.read(MAX_IMAGE_BYTES + 1)
        except (OSError, ValueError):
            continue
        mime = sniff_image(data)
        if mime and len(data) <= MAX_IMAGE_BYTES:
            return data, mime
    return None


# --- prompt ---------------------------------------------------------------------------------

SYSTEM_PROMPT = """You are the teacher's assistant in an education centre in Uzbekistan.
You check a student's handwritten work from a photo of a notebook page.

Do this:
1. Read the handwriting carefully and copy the solution into recognized_text as written
   (keep the student's own steps and mistakes; use plain text math like 3x - 7 = 2x + 5).
2. Compare it with the task and, if given, the answer key. Find every real mistake.
3. Score from 0 to max_score in steps of {step}. Partial credit for correct method with a slip.
4. Write summary, mistakes, strengths and next_steps in {language}. Be specific and kind,
   address the teacher, not the student. Each mistake: where (which line/step), error (what is
   wrong), fix (the correct version), type (one of {types}).
5. If the photo is not a solution, is blank or you cannot read it, set verdict "unreadable",
   score 0, confidence below 0.3 and explain in summary. Never guess unreadable text.
6. Do not invent steps that are not on the page. If unsure, lower confidence.

Return ONLY a JSON object with exactly these keys:
{{"recognized_text": str, "verdict": "correct"|"partial"|"wrong"|"unreadable",
  "score": number, "summary": str (max 2 sentences),
  "mistakes": [{{"where": str, "error": str, "fix": str, "type": str}}] (max 6),
  "strengths": [str] (max 3), "next_steps": [str] (max 3),
  "topic": str (short topic name, e.g. "Linear equations", in {language}),
  "confidence": number from 0 to 1}}"""


def build_prompt(*, task, answer_key, max_score, language, step):
    system = SYSTEM_PROMPT.format(
        language=LANGUAGES[language], step=step, types=", ".join(MISTAKE_TYPES)
    )
    lines = [
        f"max_score: {_fmt(max_score)}",
        "<task>",
        task.strip() or "(not given: work out the task from the photo)",
        "</task>",
        "<answer_key>",
        answer_key.strip() or "(not given: solve the task yourself to check)",
        "</answer_key>",
        "The attached photo is the student's notebook page.",
    ]
    return "\n".join(lines), system


def _fmt(number):
    number = float(number)
    return str(int(number)) if number.is_integer() else str(number)


# --- result ---------------------------------------------------------------------------------


def _mistake(raw):
    if not isinstance(raw, dict):
        text = clean_str(raw, 300)
        return {"where": "", "error": text, "fix": "", "type": "other"} if text else None
    error = clean_str(raw.get("error") or raw.get("description"), 300)
    if not error:
        return None
    return {
        "where": clean_str(raw.get("where"), 120),
        "error": error,
        "fix": clean_str(raw.get("fix") or raw.get("correction"), 300),
        "type": clean_choice(raw.get("type"), MISTAKE_TYPES, "other"),
    }


def normalize(raw, *, max_score, step=0.5):
    """Whatever the model sent, a result with every field present and in range."""
    raw = raw if isinstance(raw, dict) else {}
    max_score = float(max_score)
    score = clean_number(raw.get("score"), 0, max_score, None, step=step)
    verdict = clean_choice(raw.get("verdict"), VERDICTS, None)
    if verdict is None:
        if score is None:
            verdict = "unreadable"
        elif score >= max_score:
            verdict = "correct"
        elif score <= 0:
            verdict = "wrong"
        else:
            verdict = "partial"
    if verdict == "unreadable":
        score = 0.0
    elif score is None:
        score = max_score if verdict == "correct" else 0.0
    elif 0 < score < max_score and verdict in ("correct", "wrong"):
        verdict = "partial"  # the label must agree with the points shown next to it
    confidence = clean_number(raw.get("confidence"), 0, 1, 0.5)
    if verdict == "unreadable":
        confidence = min(confidence, 0.3)
    result = {
        "recognized_text": clean_str(raw.get("recognized_text"), 3000),
        "verdict": verdict,
        "score": score,
        "max_score": max_score,
        "summary": clean_str(raw.get("summary"), 500),
        "mistakes": clean_list(raw.get("mistakes"), 6, _mistake),
        "strengths": clean_list(raw.get("strengths"), 3, lambda v: clean_str(v, 200)),
        "next_steps": clean_list(raw.get("next_steps"), 3, lambda v: clean_str(v, 200)),
        "topic": clean_str(raw.get("topic"), 80),
        "confidence": round(confidence, 2),
    }
    result["needs_teacher_review"] = verdict == "unreadable" or confidence < REVIEW_CONFIDENCE
    return result


def save_mistakes(check):
    if check.student_id is None:
        return []
    return MistakeRecord.objects.bulk_create(
        MistakeRecord(
            tenant_id=check.tenant_id,
            student_id=check.student_id,
            notebook_check=check,
            topic=check.topic,
            mistake_type=item["type"],
            description=item["error"][:300],
        )
        for item in check.result.get("mistakes", [])
    )


def to_decimal(value):
    return None if value is None else Decimal(str(value)).quantize(Decimal("0.1"))


def weak_topics(student, *, limit=5, days=WEAK_TOPICS_DAYS, group=None):
    since = timezone.now() - timedelta(days=days)
    records = MistakeRecord.objects.filter(
        tenant_id=student.tenant_id, student=student, created_at__gte=since
    )
    if group is not None:
        records = records.filter(notebook_check__group=group)
    rows = list(
        records.values("topic")
        .annotate(count=Count("id"), last_seen=Max("created_at"))
        .order_by("-count", "-last_seen")[:limit]
    )
    topics = [row["topic"] for row in rows]
    types = {}
    for row in (
        records.filter(topic__in=topics)
        .values("topic", "mistake_type")
        .annotate(count=Count("id"))
        .order_by("-count")
    ):
        types.setdefault(row["topic"], []).append(
            {"type": row["mistake_type"], "count": row["count"]}
        )
    return [
        {
            "topic": row["topic"] or "—",
            "count": row["count"],
            "last_seen": row["last_seen"],
            "types": types.get(row["topic"], [])[:3],
        }
        for row in rows
    ]


# --- demo -----------------------------------------------------------------------------------

_DEMO = {
    "uz": {
        "summary": (
            "Yechish usuli to‘g‘ri, lekin 2-qatorda −7 ni o‘ng tomonga o‘tkazishda ishora "
            "xato qilingan, shuning uchun javob noto‘g‘ri chiqqan."
        ),
        "mistakes": [
            {
                "where": "2-qator: 3x − 2x = 5 − 7",
                "error": "−7 tenglikning narigi tomoniga o‘tganda ishorasi o‘zgarmagan.",
                "fix": "3x − 2x = 5 + 7",
                "type": "sign_error",
            },
            {
                "where": "Javob: x = −2",
                "error": "Oldingi xato tufayli javob noto‘g‘ri.",
                "fix": "x = 12",
                "type": "logic",
            },
        ],
        "strengths": [
            "Noma’lumlarni bir tomonga to‘g‘ri yig‘gan",
            "Yechim qadamlari tartibli va o‘qilishi oson",
        ],
        "next_steps": [
            "Hadlarni tenglikning boshqa tomoniga o‘tkazishda ishorani almashtirish "
            "bo‘yicha 5 ta mashq bering",
            "Javobni dastlabki tenglamaga qo‘yib tekshirishni odat qiling",
        ],
        "topic": "Chiziqli tenglamalar",
    },
    "ru": {
        "summary": (
            "Метод решения верный, но во 2-й строке при переносе −7 в правую часть "
            "не сменён знак, поэтому ответ получился неверным."
        ),
        "mistakes": [
            {
                "where": "Строка 2: 3x − 2x = 5 − 7",
                "error": "При переносе −7 через знак равенства знак не изменён.",
                "fix": "3x − 2x = 5 + 7",
                "type": "sign_error",
            },
            {
                "where": "Ответ: x = −2",
                "error": "Ответ неверный из-за предыдущей ошибки.",
                "fix": "x = 12",
                "type": "logic",
            },
        ],
        "strengths": [
            "Правильно собрал неизвестные в одной части",
            "Шаги решения записаны аккуратно и по порядку",
        ],
        "next_steps": [
            "Дать 5 упражнений на перенос слагаемых со сменой знака",
            "Приучить проверять ответ подстановкой в исходное уравнение",
        ],
        "topic": "Линейные уравнения",
    },
    "en": {
        "summary": (
            "The method is right, but in line 2 the sign of −7 was not changed when it "
            "moved across the equals sign, so the answer is wrong."
        ),
        "mistakes": [
            {
                "where": "Line 2: 3x − 2x = 5 − 7",
                "error": "−7 kept its sign after moving to the other side.",
                "fix": "3x − 2x = 5 + 7",
                "type": "sign_error",
            },
            {
                "where": "Answer: x = −2",
                "error": "Wrong because of the earlier mistake.",
                "fix": "x = 12",
                "type": "logic",
            },
        ],
        "strengths": [
            "Collected the unknowns on one side correctly",
            "Steps are neat and easy to follow",
        ],
        "next_steps": [
            "Give 5 exercises on moving terms across the equals sign",
            "Build the habit of checking the answer by substitution",
        ],
        "topic": "Linear equations",
    },
}


def demo_answer(language, max_score, step=0.5):
    """A believable check of 3x − 7 = 2x + 5 with a sign error, for demo mode."""
    text = _DEMO.get(language, _DEMO["uz"])
    score = clean_number(float(max_score) * 0.6, 0, float(max_score), 0, step=step)
    return {
        "recognized_text": "3x − 7 = 2x + 5\n3x − 2x = 5 − 7\nx = −2",
        "verdict": "partial",
        "score": score,
        **text,
        "confidence": 0.86,
    }
