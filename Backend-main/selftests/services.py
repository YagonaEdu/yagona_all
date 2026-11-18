"""Building and checking self-tests.

Vocabulary questions come straight from the list (no AI needed to write them; a
sentence is checked by the AI, or by a simple rule without a key). Material questions
are written by the AI from the material's text or file; without an AI key the
material's own sentences become "fill in the missing word" questions.
"""

import random
import re
from types import SimpleNamespace

from django.db import transaction
from django.db.models import Count
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from ai import attachments, notebook, vocab_check
from ai import service as ai_service
from ai.parsing import clean_str
from assignments.models import TeachingMaterial
from assignments.services import student_content_q
from vocab.models import VocabList
from vocab.services import display, normalize, student_lists_q, variants

from .models import SelfTest, SelfTestQuestion

Kind = SelfTest.Kind
QType = SelfTestQuestion.Type

COUNTS = (5, 10, 20)
CHOICE_OPTIONS = 4
MAX_MATERIAL_CHARS = 20000
VOCAB_KINDS = (Kind.WORDS, Kind.SENTENCES, Kind.MIX)
MATERIAL_KINDS = (Kind.CHOICE, Kind.SHORT, Kind.MIX)

NO_SOURCE = "Материал недоступен."
NO_WORDS = "В словаре нет слов."
NO_TEXT = "В материале нет текста, по которому можно составить вопросы."
NEEDS_AI = "Для этого файла нужен ИИ — добавьте текст материала или ключ ИИ."
NO_QUESTIONS = "Не получилось составить вопросы по этому материалу. Попробуйте ещё раз."


def language_for(request, requested=None):
    language = requested or (getattr(request.tenant, "language", "") or "")[:2].lower()
    return language if language in notebook.LANGUAGES else "uz"


# --- sources ---------------------------------------------------------------------------------


def vocab_sources(student):
    return (
        VocabList.objects.filter(tenant=student.tenant)
        .filter(student_lists_q(student))
        .annotate(word_count=Count("words"))
        .filter(word_count__gt=0)
        .order_by("title")
    )


def material_sources(request):
    return (
        TeachingMaterial.objects.filter(
            tenant=request.tenant, status=TeachingMaterial.Status.PUBLISHED
        )
        .filter(student_content_q(request))
        .select_related("course", "group")
        .order_by("-created_at")
    )


def material_usable(material):
    return bool((material.text_content or "").strip() or material.file)


class _StoredFile:
    """A saved material file in the shape attachments.read_attachment() expects."""

    def __init__(self, field):
        self._field = field
        self.name = field.name.rsplit("/", 1)[-1]
        self.size = field.size

    def read(self, limit):
        with self._field.open("rb") as handle:
            return handle.read(limit)


def material_content(material):
    """{"kind": "text", "text"} or an attachment dict for a PDF/photo, or None."""
    text = (material.text_content or "").strip()
    if text:
        return {"kind": "text", "name": material.title, "text": text}
    if not material.file:
        return None
    try:
        return attachments.read_attachment(_StoredFile(material.file))
    except (OSError, ValueError, ValidationError):
        return None


# --- vocabulary questions ---------------------------------------------------------------------


def _side(word, to_term):
    """(prompt, answer) for a word in one direction."""
    if to_term:
        return display(word.translation), word.term
    return word.term, word.translation


def _explain(word):
    text = f"{word.term} — {display(word.translation)}"
    return f"{text}. {word.example}" if word.example else text


def build_vocab_questions(*, test, words, kind, count, rng):
    pool = list(words)
    selected = rng.sample(pool, min(count, len(pool)))
    questions = []
    for order, word in enumerate(selected, start=1):
        if kind == Kind.SENTENCES:
            qtype = QType.SENTENCE
        elif kind == Kind.MIX:
            qtype = rng.choice([QType.CHOICE, QType.TYPING, QType.SENTENCE])
        else:
            qtype = rng.choice([QType.CHOICE, QType.TYPING])
        options = []
        if qtype == QType.SENTENCE:
            prompt, expected = word.term, word.term
        else:
            to_term = rng.random() < 0.5
            prompt, expected = _side(word, to_term)
            if qtype == QType.CHOICE:
                correct = display(expected)
                others = {
                    display(_side(other, to_term)[1]) for other in pool if other.id != word.id
                }
                others = [item for item in others if normalize(item) != normalize(correct)]
                if len(others) >= CHOICE_OPTIONS - 1:
                    options = rng.sample(sorted(others), CHOICE_OPTIONS - 1) + [correct]
                    rng.shuffle(options)
                    expected = correct
                else:
                    qtype = QType.TYPING  # too few other words to mix in
        questions.append(
            SelfTestQuestion(
                tenant=test.tenant,
                test=test,
                order=order,
                question_type=qtype,
                prompt=prompt[:600],
                options=options,
                expected=expected[:500],
                explanation=_explain(word)[:1000],
                word=word,
            )
        )
    return questions


# --- material questions -----------------------------------------------------------------------

MATERIAL_SYSTEM = """You write practice questions for a student, strictly from the study
material given to you (as text or as an attached file). Every question must be answerable
from the material alone; never use outside facts. Write questions, options, answers and
explanations in {language}, unless the material teaches a foreign language — then keep
quoted words and examples in that language.
Question types you may use: {types}.
- "choice": "question", "options" (exactly 4 distinct short options), "answer_index"
  (0-3, the right option), "explanation" (1-2 sentences: why it is right, from the material).
- "short": "question" that has a short answer (a word, a number or a short phrase),
  "answer" (the model answer), "explanation" (1-2 sentences from the material).
Return exactly {count} questions{mix}. Vary the topics across the whole material.
Return ONLY JSON: {{"questions": [{{"type": ..., ...}}]}}"""

FILL_PROMPT = {
    "uz": "Boʻsh joyga mos soʻzni toping",
    "ru": "Вставьте пропущенное слово",
    "en": "Fill in the missing word",
}
FILL_EXPLAIN = {"uz": "Materialdan:", "ru": "Из материала:", "en": "From the material:"}
WORD_RE = re.compile(r"[^\W\d_]{5,}", re.UNICODE)


def _material_types(kind):
    if kind == Kind.CHOICE:
        return [QType.CHOICE]
    if kind == Kind.SHORT:
        return [QType.SHORT]
    return [QType.CHOICE, QType.SHORT]


def normalize_material_questions(raw, types, count):
    """Valid (type, prompt, options, expected, explanation) tuples from the model's JSON."""
    items = raw.get("questions") if isinstance(raw, dict) else None
    out = []
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        qtype = item.get("type")
        prompt = clean_str(item.get("question"), 600)
        explanation = clean_str(item.get("explanation"), 1000)
        if not prompt or qtype not in types:
            continue
        if qtype == QType.CHOICE:
            options = [clean_str(option, 200) for option in item.get("options") or []]
            options = [option for option in options if option]
            index = item.get("answer_index")
            if (
                len(options) != CHOICE_OPTIONS
                or len({normalize(option) for option in options}) != CHOICE_OPTIONS
                or not isinstance(index, int)
                or isinstance(index, bool)
                or not 0 <= index < CHOICE_OPTIONS
            ):
                continue
            out.append((QType.CHOICE, prompt, options, options[index], explanation))
        else:
            answer = clean_str(item.get("answer"), 300)
            if answer:
                out.append((QType.SHORT, prompt, [], answer, explanation))
        if len(out) == count:
            break
    return out


def demo_material_questions(text, types, count, language, rng):
    """No-AI questions: a sentence of the material with its longest word left out."""
    sentences = [
        part.strip()
        for part in re.split(r"(?<=[.!?])\s+|\n+", text)
        if 25 <= len(part.strip()) <= 300 and WORD_RE.search(part)
    ]
    rng.shuffle(sentences)
    vocabulary = sorted({word for sentence in sentences for word in WORD_RE.findall(sentence)})
    out = []
    for sentence in sentences:
        target = max(WORD_RE.findall(sentence), key=len)
        prompt = f"{FILL_PROMPT[language]}: {sentence.replace(target, '_____', 1)}"
        explanation = f"{FILL_EXPLAIN[language]} {sentence}"
        qtype = rng.choice(types)
        others = [word for word in vocabulary if word.lower() != target.lower()]
        if qtype == QType.CHOICE and len(others) >= CHOICE_OPTIONS - 1:
            options = rng.sample(others, CHOICE_OPTIONS - 1) + [target]
            rng.shuffle(options)
            out.append((QType.CHOICE, prompt[:600], options, target, explanation))
        else:
            out.append((QType.SHORT, prompt[:600], [], target, explanation))
        if len(out) == count:
            break
    return out


def build_material_questions(*, request, test, material, kind, count, language, rng):
    content = material_content(material)
    if content is None:
        raise ValidationError({"source_id": NO_TEXT})
    types = _material_types(kind)
    text = content.get("text") or ""
    demo = (
        (lambda: {"questions": [], "_demo": True})
        if not text
        else (
            lambda: {
                "_demo": True,
                "_rows": demo_material_questions(text, types, count, language, rng),
            }
        )
    )
    images, lines = [], []
    if content["kind"] == "text":
        cut = text[:MAX_MATERIAL_CHARS]
        lines = [f'<material title="{material.title[:200]}">', cut, "</material>"]
    else:
        images, lines = attachments.for_model(content)
    system = MATERIAL_SYSTEM.format(
        language=notebook.LANGUAGES[language],
        types=", ".join(f'"{item}"' for item in types),
        count=count,
        mix=" (about half of each type)" if len(types) > 1 else "",
    )
    result = ai_service.run(
        request, "selftest_material", "\n".join(lines), system, images, demo=demo, timeout=90
    )
    data = result.data if isinstance(result.data, dict) else {}
    if data.get("_demo"):
        rows = data.get("_rows") or []
        if not rows and not text:
            raise ValidationError({"source_id": NEEDS_AI})
    else:
        rows = normalize_material_questions(data, types, count)
    if not rows:
        raise ValidationError({"source_id": NO_QUESTIONS})
    test.is_demo = bool(result.demo)
    return [
        SelfTestQuestion(
            tenant=test.tenant,
            test=test,
            order=order,
            question_type=qtype,
            prompt=prompt,
            options=options,
            expected=expected[:500],
            explanation=explanation,
        )
        for order, (qtype, prompt, options, expected, explanation) in enumerate(rows, start=1)
    ]


# --- creating ---------------------------------------------------------------------------------


@transaction.atomic
def create_test(*, request, student, source, source_id, kind, count, language, rng=None):
    rng = rng or random.Random()
    if count not in COUNTS:
        raise ValidationError({"count": f"Выберите {', '.join(map(str, COUNTS))}."})
    test = SelfTest(tenant=request.tenant, student=student, source=source, kind=kind)
    if source == SelfTest.Source.VOCAB:
        if kind not in VOCAB_KINDS:
            raise ValidationError({"kind": "Для словаря: words, sentences или mix."})
        vocab_list = vocab_sources(student).filter(id=source_id).first()
        if vocab_list is None:
            raise ValidationError({"source_id": NO_SOURCE})
        words = list(vocab_list.words.all())
        if not words:
            raise ValidationError({"source_id": NO_WORDS})
        test.vocab_list, test.source_title = vocab_list, vocab_list.title[:200]
        test.save()
        questions = build_vocab_questions(test=test, words=words, kind=kind, count=count, rng=rng)
    else:
        if kind not in MATERIAL_KINDS:
            raise ValidationError({"kind": "Для материала: choice, short или mix."})
        material = material_sources(request).filter(id=source_id).first()
        if material is None:
            raise ValidationError({"source_id": NO_SOURCE})
        test.material, test.source_title = material, material.title[:200]
        test.save()
        questions = build_material_questions(
            request=request,
            test=test,
            material=material,
            kind=kind,
            count=count,
            language=language,
            rng=rng,
        )
    SelfTestQuestion.objects.bulk_create(questions)
    test.total = len(questions)
    test.save(update_fields=["total", "is_demo", "updated_at"])
    return test


# --- checking ---------------------------------------------------------------------------------

SHORT_SYSTEM = """You check a student's short answer to a practice question against the
model answer taken from the study material. "correct": true when the student's answer
means the same as the model answer (other wording, small spelling slips and synonyms are
fine; a different fact is wrong; an empty or off-topic answer is wrong). "feedback" in
{language}: 1-2 short, kind sentences — confirm, or say what was missing.
Return ONLY JSON: {{"correct": bool, "feedback": str}}"""

SHORT_DEMO = {
    "uz": ("Toʻgʻri!", "Toʻliq emas. Toʻgʻri javob: {answer}"),
    "ru": ("Верно!", "Не совсем. Правильный ответ: {answer}"),
    "en": ("Correct!", "Not quite. The answer is: {answer}"),
}
CHOICE_TEXT = {
    "uz": ("Toʻgʻri!", "Notoʻgʻri. Toʻgʻri javob: {answer}"),
    "ru": ("Верно!", "Неверно. Правильный ответ: {answer}"),
    "en": ("Correct!", "Not right. The answer is: {answer}"),
}


def _tokens(text):
    return {normalize(word) for word in re.findall(r"\w+", text or "") if len(word) > 1}


def demo_short_check(question, given, language):
    expected = normalize(question.expected)
    tokens, wanted = _tokens(given), _tokens(question.expected)
    correct = (
        normalize(given) == expected or bool(wanted) and (len(tokens & wanted) / len(wanted) >= 0.6)
    )
    good, bad = SHORT_DEMO[language]
    return {
        "correct": correct,
        "feedback": good if correct else bad.format(answer=question.expected),
    }


def _check_sentence(request, question, given, language):
    word = question.word or SimpleNamespace(term=question.expected, translation="", example="")
    fallback = vocab_check.demo_check(word, given, language)
    prompt, system = vocab_check.build_prompt(word, given, language)
    result = ai_service.run(request, "selftest_sentence", prompt, system, demo=lambda: fallback)
    verdict = vocab_check.normalize(result.data, fallback)
    feedback = verdict["feedback"]
    if verdict.get("corrected") and normalize(verdict["corrected"]) != normalize(given):
        feedback = f"{feedback}\n✓ {verdict['corrected']}"
    if verdict.get("example"):
        feedback = f"{feedback}\n• {verdict['example']}"
    return verdict["correct"], feedback


def _check_short(request, question, given, language):
    fallback = demo_short_check(question, given, language)
    prompt = "\n".join(
        [
            f"<question>{question.prompt}</question>",
            f"<model_answer>{question.expected}</model_answer>",
            f"<student_answer>{given}</student_answer>",
        ]
    )
    system = SHORT_SYSTEM.format(language=notebook.LANGUAGES[language])
    result = ai_service.run(request, "selftest_short", prompt, system, demo=lambda: fallback)
    data = result.data if isinstance(result.data, dict) else {}
    if not isinstance(data.get("correct"), bool):
        data = fallback
    return data["correct"], clean_str(data.get("feedback"), 400) or fallback["feedback"]


@transaction.atomic
def answer_question(*, request, test, question_id, given, language):
    if test.status != SelfTest.Status.IN_PROGRESS:
        raise ValidationError({"detail": "Тест уже завершён."})
    question = (
        SelfTestQuestion.objects.select_for_update().filter(test=test, id=question_id).first()
    )
    if question is None:
        raise ValidationError({"detail": "Вопрос не найден."})
    if question.answered_at is not None:
        return question  # an answer is final: a second tap changes nothing
    given = (given or "").strip()[:1000]
    if not given:
        raise ValidationError({"given_answer": "Напишите ответ."})
    good, bad = CHOICE_TEXT[language]
    if question.question_type == QType.CHOICE:
        correct = given == question.expected
        feedback = good if correct else bad.format(answer=question.expected)
    elif question.question_type == QType.TYPING:
        correct = normalize(given) in variants(question.expected)
        feedback = good if correct else bad.format(answer=display(question.expected))
    elif question.question_type == QType.SENTENCE:
        correct, feedback = _check_sentence(request, question, given, language)
    else:
        correct, feedback = _check_short(request, question, given, language)
    question.given_answer = given
    question.is_correct = correct
    question.feedback = feedback
    question.answered_at = timezone.now()
    question.save(
        update_fields=["given_answer", "is_correct", "feedback", "answered_at", "updated_at"]
    )
    return question


def finish_test(test):
    if test.status == SelfTest.Status.FINISHED:
        return test
    questions = list(test.questions.all())
    test.total = len(questions)
    test.correct_count = sum(1 for question in questions if question.is_correct)
    test.score_percent = round(100 * test.correct_count / test.total) if test.total else 0
    test.status = SelfTest.Status.FINISHED
    test.finished_at = timezone.now()
    test.save(
        update_fields=[
            "total",
            "correct_count",
            "score_percent",
            "status",
            "finished_at",
            "updated_at",
        ]
    )
    return test
