import csv
import io
import random
import re
import secrets
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from academics.models import Group
from audit.models import record_audit
from notifications.services.learning import format_when, notify_students
from students.models import Student
from students.services import active_group_ids
from tenants.models import Membership

from .models import VocabAnswer, VocabAttempt, VocabExam, VocabList, VocabProgress, VocabWord

Attempt = VocabAttempt.Status
Direction = VocabExam.Direction
QuestionType = VocabAnswer.QuestionType

CHOICE_OPTIONS = 4
# Network latency allowance: an answer sent in the last second still counts.
DEADLINE_GRACE = timedelta(seconds=3)
LEITNER_DAYS = {1: 1, 2: 2, 3: 4, 4: 8, 5: 16}
LEARNED_BOX = 5
PRACTICE_BATCH = 20
IMPORT_MAX_ROWS = 2000

_random = secrets.SystemRandom()


class AttemptClosed(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Время экзамена истекло."
    default_code = "attempt_closed"


# --- answer checking -----------------------------------------------------------


def normalize(text):
    value = (text or "").strip().lower().replace("ё", "е")
    value = re.sub(r"\s+", " ", value)
    return value.rstrip(".").strip()


def variants(value):
    return [item for item in (normalize(part) for part in (value or "").split("|")) if item]


def display(value):
    """'кошка|кот' -> 'кошка, кот' for prompts and choice buttons."""
    return ", ".join(part.strip() for part in (value or "").split("|") if part.strip())


def check_answer(answer, given):
    if not normalize(given):
        return False
    if answer.question_type == QuestionType.CHOICE:
        return given == answer.expected
    return normalize(given) in variants(answer.expected)


# --- scoping -------------------------------------------------------------------


def student_lists_q(student):
    group_ids = list(active_group_ids(student))
    course_ids = Group.objects.filter(id__in=group_ids).values_list("course_id", flat=True)
    return Q(is_published=True) & (
        Q(group_id__in=group_ids)
        | Q(group__isnull=True, course_id__in=course_ids)
        | Q(group__isnull=True, course__isnull=True)
    )


def teacher_lists_q(membership):
    taught = Group.objects.filter(teacher=membership)
    return (
        Q(created_by=membership.user_id)
        | Q(group__in=taught)
        | Q(group__isnull=True, course_id__in=taught.values("course_id"))
    )


def ensure_teacher_group(membership, group):
    if group and membership.role == Membership.Role.TEACHER and group.teacher_id != membership.id:
        raise PermissionDenied("Можно работать только со своими группами.")


def ensure_can_edit_list(membership, vocab_list):
    if membership.role != Membership.Role.TEACHER:
        return
    if vocab_list.created_by_id == membership.user_id:
        return
    if vocab_list.group_id and vocab_list.group.teacher_id == membership.id:
        return
    raise PermissionDenied("Редактировать можно только свои словари.")


# --- exam window ---------------------------------------------------------------


def exam_window_error(exam, now=None):
    now = now or timezone.now()
    if not exam.is_published:
        return "Экзамен не опубликован."
    if exam.opens_at and now < exam.opens_at:
        return f"Экзамен откроется {format_when(exam.tenant, exam.opens_at)}."
    if exam.closes_at and now >= exam.closes_at:
        return "Экзамен уже закрыт."
    return None


def attempts_used(exam, student):
    return exam.attempts.filter(student=student).exclude(status=Attempt.IN_PROGRESS).count()


def validate_exam_ready(exam):
    words = exam.list.words.count()
    if words == 0:
        raise ValidationError({"list": "В словаре нет слов."})
    if exam.mode != VocabExam.Mode.TYPING and words < CHOICE_OPTIONS:
        raise ValidationError(
            {"mode": f"Для вопросов с вариантами нужно минимум {CHOICE_OPTIONS} слова."}
        )


# --- question generation -------------------------------------------------------


def _side(word, direction):
    """(prompt, answer) for a word in the given direction."""
    if direction == Direction.TERM_TO_TRANSLATION:
        return word.term, word.translation
    return display(word.translation), word.term


def build_questions(exam):
    words = list(exam.list.words.all())
    if exam.shuffle:
        _random.shuffle(words)
    selected = words[: min(exam.questions_count, len(words))]
    questions = []
    for order, word in enumerate(selected, start=1):
        direction = exam.direction
        if direction == Direction.BOTH:
            direction = _random.choice(
                [Direction.TERM_TO_TRANSLATION, Direction.TRANSLATION_TO_TERM]
            )
        qtype = exam.mode
        if qtype == VocabExam.Mode.MIXED:
            qtype = _random.choice([QuestionType.CHOICE, QuestionType.TYPING])
        prompt, answer = _side(word, direction)
        options = []
        if qtype == QuestionType.CHOICE:
            correct = display(answer)
            pool = list(
                {display(_side(other, direction)[1]) for other in words if other.id != word.id}
            )
            pool = [item for item in pool if normalize(item) != normalize(correct)]
            if len(pool) >= CHOICE_OPTIONS - 1:
                options = _random.sample(pool, CHOICE_OPTIONS - 1) + [correct]
                _random.shuffle(options)
                answer = correct
            else:
                qtype = QuestionType.TYPING  # not enough distinct distractors
        questions.append(
            VocabAnswer(
                tenant=exam.tenant,
                word=word,
                order=order,
                question_type=qtype,
                direction=direction,
                prompt=prompt[:300],
                options=options,
                expected=answer[:300],
            )
        )
    return questions


# --- attempts ------------------------------------------------------------------


def expire_if_needed(attempt, now=None):
    now = now or timezone.now()
    if attempt.status == Attempt.IN_PROGRESS and now > attempt.deadline_at + DEADLINE_GRACE:
        finish_attempt(attempt=attempt, now=now, expired=True)
        return True
    return False


def expire_stale(exam=None, student=None, now=None):
    now = now or timezone.now()
    stale = VocabAttempt.objects.filter(
        status=Attempt.IN_PROGRESS, deadline_at__lt=now - DEADLINE_GRACE
    )
    if exam is not None:
        stale = stale.filter(exam=exam)
    if student is not None:
        stale = stale.filter(student=student)
    for attempt in stale.select_related("exam", "student", "tenant"):
        finish_attempt(attempt=attempt, now=now, expired=True)


def start_attempt(*, exam, student, now=None):
    now = now or timezone.now()
    expire_stale(exam=exam, student=student, now=now)
    current = exam.attempts.filter(student=student, status=Attempt.IN_PROGRESS).first()
    if current:
        return current
    error = exam_window_error(exam, now)
    if error:
        raise ValidationError({"detail": error})
    if exam.attempts_allowed and attempts_used(exam, student) >= exam.attempts_allowed:
        raise ValidationError({"detail": "Попытки закончились."})
    validate_exam_ready(exam)
    deadline = now + timedelta(seconds=exam.time_limit_sec)
    if exam.closes_at:
        deadline = min(deadline, exam.closes_at)
    questions = build_questions(exam)
    try:
        with transaction.atomic():
            attempt = VocabAttempt.objects.create(
                tenant=exam.tenant,
                exam=exam,
                student=student,
                started_at=now,
                deadline_at=deadline,
                total=len(questions),
            )
            for question in questions:
                question.attempt = attempt
            VocabAnswer.objects.bulk_create(questions)
    except IntegrityError:
        # A parallel request opened the attempt first; resume that one.
        return exam.attempts.get(student=student, status=Attempt.IN_PROGRESS)
    return attempt


def save_answer(*, attempt, answer_id, given, now=None):
    now = now or timezone.now()
    # Expire outside the write transaction: raising 409 must not roll the expiry back.
    if expire_if_needed(attempt, now):
        raise AttemptClosed()
    with transaction.atomic():
        return _store_answer(attempt=attempt, answer_id=answer_id, given=given, now=now)


def _store_answer(*, attempt, answer_id, given, now):
    attempt = VocabAttempt.objects.select_for_update().get(pk=attempt.pk)
    if attempt.status != Attempt.IN_PROGRESS:
        raise AttemptClosed("Попытка уже завершена.")
    answer = attempt.answers.filter(id=answer_id).first()
    if answer is None:
        from django.http import Http404

        raise Http404
    given = (given or "")[:300]
    if answer.question_type == QuestionType.CHOICE and given and given not in answer.options:
        raise ValidationError({"given_answer": "Выберите один из вариантов."})
    answer.given_answer = given
    answer.is_correct = check_answer(answer, given)
    answer.answered_at = now if given else None
    answer.save(update_fields=["given_answer", "is_correct", "answered_at", "updated_at"])
    return answer


@transaction.atomic
def finish_attempt(*, attempt, now=None, expired=False, actor=None, request=None):
    now = now or timezone.now()
    attempt = (
        VocabAttempt.objects.select_for_update()
        .select_related("exam", "student", "tenant")
        .get(pk=attempt.pk)
    )
    if attempt.status != Attempt.IN_PROGRESS:
        return attempt
    answers = list(attempt.answers.all())
    correct = sum(1 for item in answers if item.is_correct)
    for item in answers:
        if item.is_correct is None:
            item.is_correct = False
    VocabAnswer.objects.bulk_update(answers, ["is_correct"])
    attempt.correct_count = correct
    attempt.total = len(answers)
    attempt.score_percent = round(correct * 100 / len(answers)) if answers else 0
    attempt.status = Attempt.EXPIRED if expired else Attempt.FINISHED
    attempt.finished_at = min(now, attempt.deadline_at) if expired else now
    attempt.save()
    record_audit(
        tenant=attempt.tenant,
        actor=actor,
        action="vocab.attempt_finish",
        instance=attempt,
        changes={"score_percent": attempt.score_percent, "status": attempt.status},
        request=request,
    )
    exam = attempt.exam
    passed = attempt.score_percent >= exam.pass_score
    transaction.on_commit(
        lambda: notify_students(
            tenant=attempt.tenant,
            students=[attempt.student],
            key="vocab_exam_result",
            context={
                "title": exam.title,
                "score": attempt.score_percent,
                "verdict": "сдано" if passed else "не сдано",
            },
            title="Результат экзамена",
            metadata={"route": "vocab", "attempt_id": str(attempt.id)},
        )
    )
    return attempt


def exam_students(exam):
    return Student.objects.filter(
        tenant=exam.tenant,
        enrollments__group=exam.group,
        enrollments__status="active",
    ).distinct()


def notify_exam_opened(exam, now=None):
    now = now or timezone.now()
    if exam.opened_notified_at or exam_window_error(exam, now):
        return False
    exam.opened_notified_at = now
    exam.save(update_fields=["opened_notified_at", "updated_at"])
    students = list(exam_students(exam))
    closes = format_when(exam.tenant, exam.closes_at) if exam.closes_at else "без ограничения"
    transaction.on_commit(
        lambda: notify_students(
            tenant=exam.tenant,
            students=students,
            key="vocab_exam_opened",
            context={"title": exam.title, "closes": closes},
            title="Открыт экзамен по словам",
            metadata={"route": "vocab", "exam_id": str(exam.id)},
        )
    )
    return True


def send_exam_open_notifications(now=None):
    now = now or timezone.now()
    expire_stale(now=now)
    pending = VocabExam.objects.filter(is_published=True, opened_notified_at__isnull=True).filter(
        Q(opens_at__isnull=True) | Q(opens_at__lte=now)
    )
    return sum(
        1 for exam in pending.select_related("tenant", "list") if notify_exam_opened(exam, now)
    )


# --- Leitner practice ----------------------------------------------------------


def practice_words(student, list_id=None):
    lists = VocabList.objects.filter(tenant=student.tenant).filter(student_lists_q(student))
    if list_id:
        lists = lists.filter(id=list_id)
    return VocabWord.objects.filter(list__in=lists)


def practice_queue(student, list_id=None, now=None):
    """Due reviews first (oldest first), then words never practised."""
    now = now or timezone.now()
    words = practice_words(student, list_id)
    progress = VocabProgress.objects.filter(student=student, word__in=words)
    due = progress.filter(next_review_at__lte=now).select_related("word").order_by("next_review_at")
    fresh = words.exclude(id__in=progress.values("word_id")).order_by("list_id", "order")
    due_count = due.count() + fresh.count()
    cards = [row.word for row in due[:PRACTICE_BATCH]]
    if len(cards) < PRACTICE_BATCH:
        cards += list(fresh[: PRACTICE_BATCH - len(cards)])
    boxes = {row.word_id: row.box for row in progress.filter(word__in=cards)}
    return due_count, cards, boxes


# --- practice exercises -------------------------------------------------------------------
# Each card of the queue gets a task that fits how well the word is known:
#   new / box 1 -> "choice":   the word, pick its translation out of 4;
#   box 2       -> "reverse":  the translation, pick the word out of 4;
#   box 3+      -> "sentence": write your own sentence with the word (checked by AI).
# Without 3 other words to mix in, the card stays a plain "flashcard".
CHOICE_OPTIONS = 4


def _options(correct, pool, rng):
    others = list(
        {value for value in pool if value and value.strip().lower() != correct.strip().lower()}
    )
    if len(others) < CHOICE_OPTIONS - 1:
        return None
    options = rng.sample(others, CHOICE_OPTIONS - 1) + [correct]
    rng.shuffle(options)
    return options


def practice_exercises(student, cards, boxes, rng=None):
    """{word_id: {"mode", "prompt", "options", "answer"}} for the practice queue."""
    rng = rng or random.Random()
    pool = list(practice_words(student).values_list("term", "translation")[:500])
    terms = [term for term, _ in pool]
    translations = [translation for _, translation in pool]
    exercises = {}
    for word in cards:
        box = boxes.get(word.id) or 1
        if box >= 3:
            exercises[word.id] = {
                "mode": "sentence",
                "prompt": word.term,
                "options": [],
                "answer": "",
            }
            continue
        if box == 2:
            options = _options(word.term, terms, rng)
            task = {"mode": "reverse", "prompt": word.translation, "answer": word.term}
        else:
            options = _options(word.translation, translations, rng)
            task = {"mode": "choice", "prompt": word.term, "answer": word.translation}
        if options is None:
            task = {"mode": "flashcard", "prompt": word.term, "answer": word.translation}
            options = []
        exercises[word.id] = {**task, "options": options}
    return exercises


@transaction.atomic
def review_word(*, student, word, known, now=None):
    now = now or timezone.now()
    progress, _ = VocabProgress.objects.select_for_update().get_or_create(
        tenant=student.tenant, student=student, word=word
    )
    if known:
        progress.box = min(progress.box + 1, LEARNED_BOX)
        progress.correct_streak += 1
    else:
        progress.box = 1
        progress.correct_streak = 0
    progress.next_review_at = now + timedelta(days=LEITNER_DAYS[progress.box])
    progress.last_reviewed_at = now
    progress.save()
    return progress


def add_to_practice(*, student, words, now=None):
    now = now or timezone.now()
    for word in words:
        VocabProgress.objects.update_or_create(
            tenant=student.tenant,
            student=student,
            word=word,
            defaults={"box": 1, "correct_streak": 0, "next_review_at": now},
        )
    return len(words)


# --- CSV import ----------------------------------------------------------------


def _decode(raw):
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise ValidationError({"file": "Не удалось прочитать файл: сохраните его в UTF-8."})


HEADER_WORDS = {"term", "word", "слово", "термин"}


@transaction.atomic
def import_words(*, vocab_list, text):
    rows = list(csv.reader(io.StringIO(text), delimiter=";"))
    if len(rows) > IMPORT_MAX_ROWS:
        raise ValidationError({"file": f"Не больше {IMPORT_MAX_ROWS} строк за раз."})
    known = {normalize(term) for term in vocab_list.words.values_list("term", flat=True)}
    order = vocab_list.words.count()
    created, skipped, errors = 0, 0, []
    for line, row in enumerate(rows, start=1):
        cells = [cell.strip() for cell in row]
        if not any(cells):
            continue
        if line == 1 and cells and normalize(cells[0]) in HEADER_WORDS:
            continue
        term = cells[0] if cells else ""
        translation = cells[1] if len(cells) > 1 else ""
        if not term or not translation:
            errors.append({"line": line, "error": "Нужны слово и перевод через «;»."})
            continue
        if normalize(term) in known:
            skipped += 1
            continue
        known.add(normalize(term))
        order += 1
        VocabWord.objects.create(
            tenant=vocab_list.tenant,
            list=vocab_list,
            term=term[:200],
            translation=translation[:300],
            example=cells[2] if len(cells) > 2 else "",
            order=order,
        )
        created += 1
    return {"created": created, "skipped": skipped, "errors": errors}


def decode_upload(uploaded):
    if uploaded.size > 2 * 1024 * 1024:
        raise ValidationError({"file": "CSV больше 2 МБ."})
    return _decode(uploaded.read())


def record_exam_created(exam, actor, request):
    record_audit(
        tenant=exam.tenant,
        actor=actor,
        action="vocab.exam_create",
        instance=exam,
        changes={"title": exam.title, "group": str(exam.group_id), "list": str(exam.list_id)},
        request=request,
    )
