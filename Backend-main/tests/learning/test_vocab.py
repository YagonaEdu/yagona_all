import json
from datetime import date, timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from freezegun import freeze_time
from rest_framework import status
from rest_framework.test import APIClient

from academics.models import Enrollment, Group
from students.models import Student
from tenants.models import Membership
from users.models import User
from vocab.models import VocabAnswer, VocabAttempt, VocabExam, VocabList, VocabProgress, VocabWord
from vocab.services import check_answer, normalize, variants

WORDS = [
    ("apple", "яблоко"),
    ("tree", "дерево|ёлка"),
    ("house", "дом"),
    ("cat", "кошка|кот"),
    ("dog", "собака"),
    ("sun", "солнце"),
]


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def vocab(tenant, academic_setup, teacher_membership):
    course, group, _ = academic_setup
    user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name="Алишер", user=user)
    classmate = Student.objects.create(tenant=tenant, full_name="Бобур")
    for item in (student, classmate):
        Enrollment.objects.create(tenant=tenant, student=item, group=group, joined_at=date.today())
    vocab_list = VocabList.objects.create(
        tenant=tenant, course=course, group=group, title="Unit 1", level="A1", is_published=True
    )
    for order, (term, translation) in enumerate(WORDS, start=1):
        VocabWord.objects.create(
            tenant=tenant, list=vocab_list, term=term, translation=translation, order=order
        )
    return {
        "group": group,
        "course": course,
        "list": vocab_list,
        "student": student,
        "student_client": client_for(user, tenant),
        "teacher_client": client_for(teacher_membership.user, tenant),
    }


def make_exam(tenant, vocab, **extra):
    data = {
        "tenant": tenant,
        "list": vocab["list"],
        "group": vocab["group"],
        "title": "Exam",
        "mode": "choice",
        "questions_count": 5,
        "time_limit_sec": 300,
        "attempts_allowed": 1,
        "pass_score": 60,
        "is_published": True,
    }
    data.update(extra)
    return VocabExam.objects.create(**data)


# --- normalisation --------------------------------------------------------------


def test_normalize_rules():
    assert normalize("  Ёлка.  ") == "елка"
    assert normalize("big   red  apple") == "big red apple"
    assert variants("дерево | Ёлка") == ["дерево", "елка"]


def test_typing_answer_accepts_any_variant():
    answer = VocabAnswer(question_type="typing", expected="дерево|ёлка")
    assert check_answer(answer, " Елка. ")
    assert check_answer(answer, "ДЕРЕВО")
    assert not check_answer(answer, "дерев")
    assert not check_answer(answer, "")


# --- exam flow ------------------------------------------------------------------


@pytest.mark.django_db
def test_start_hides_answers_and_resumes_same_attempt(vocab, tenant):
    exam = make_exam(tenant, vocab)
    client = vocab["student_client"]
    response = client.post(f"/api/v1/vocab-exams/{exam.id}/start")
    assert response.status_code == status.HTTP_201_CREATED, response.data
    raw = json.dumps(response.data, default=str)
    assert "expected" not in raw and "is_correct" not in raw and "review" in raw
    assert response.data["review"] is None
    questions = response.data["questions"]
    assert len(questions) == 5
    for question in questions:
        assert len(question["options"]) == 4
        assert len(set(question["options"])) == 4
        stored = VocabAnswer.objects.get(id=question["id"])
        assert stored.expected in question["options"]

    again = client.post(f"/api/v1/vocab-exams/{exam.id}/start")
    assert again.data["id"] == response.data["id"]
    detail = client.get(f"/api/v1/vocab-attempts/{response.data['id']}")
    assert "expected" not in json.dumps(detail.data, default=str)


@pytest.mark.django_db
def test_answers_finish_and_review(vocab, tenant):
    exam = make_exam(tenant, vocab, mode="typing", direction="translation_to_term")
    client = vocab["student_client"]
    attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
    for index, question in enumerate(attempt["questions"]):
        stored = VocabAnswer.objects.get(id=question["id"])
        given = stored.expected.upper() + "." if index < 3 else "wrong"
        saved = client.put(
            f"/api/v1/vocab-attempts/{attempt['id']}/answers/{question['id']}",
            {"given_answer": given},
            format="json",
        )
        assert saved.status_code == 200
        assert "is_correct" not in saved.data
    result = client.post(f"/api/v1/vocab-attempts/{attempt['id']}/finish").data
    assert result["status"] == "finished"
    assert result["correct_count"] == 3
    assert result["score_percent"] == 60
    assert result["passed"] is True
    assert len(result["review"]) == 5
    assert all("expected" in row for row in result["review"])
    closed = client.put(
        f"/api/v1/vocab-attempts/{attempt['id']}/answers/{attempt['questions'][0]['id']}",
        {"given_answer": "x"},
        format="json",
    )
    assert closed.status_code == status.HTTP_409_CONFLICT


@pytest.mark.django_db
def test_choice_answer_must_be_an_option(vocab, tenant):
    exam = make_exam(tenant, vocab)
    client = vocab["student_client"]
    attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
    question = attempt["questions"][0]
    response = client.put(
        f"/api/v1/vocab-attempts/{attempt['id']}/answers/{question['id']}",
        {"given_answer": "made up"},
        format="json",
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_timer_is_enforced_by_server(vocab, tenant):
    exam = make_exam(tenant, vocab, time_limit_sec=60)
    client = vocab["student_client"]
    with freeze_time(timezone.now()) as frozen:
        attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
        question = attempt["questions"][0]
        frozen.tick(timedelta(seconds=70))
        late = client.put(
            f"/api/v1/vocab-attempts/{attempt['id']}/answers/{question['id']}",
            {"given_answer": question["options"][0]},
            format="json",
        )
        assert late.status_code == status.HTTP_409_CONFLICT
        stored = VocabAttempt.objects.get(id=attempt["id"])
        assert stored.status == "expired"
        assert stored.score_percent == 0
        assert stored.finished_at == stored.deadline_at


@pytest.mark.django_db
def test_abandoned_attempt_expires_on_read(vocab, tenant):
    exam = make_exam(tenant, vocab, time_limit_sec=60, attempts_allowed=2)
    client = vocab["student_client"]
    with freeze_time(timezone.now()) as frozen:
        attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
        frozen.tick(timedelta(minutes=5))
        detail = client.get(f"/api/v1/vocab-attempts/{attempt['id']}").data
        assert detail["status"] == "expired"
        assert detail["questions"] is None and detail["review"]
        listed = client.get("/api/v1/vocab-exams").data["results"][0]
        assert listed["attempts_used"] == 1
        assert listed["in_progress_attempt"] is None
        assert listed["can_start"] is True


@pytest.mark.django_db
def test_deadline_is_capped_by_closing_time(vocab, tenant):
    closes = timezone.now() + timedelta(seconds=90)
    exam = make_exam(tenant, vocab, time_limit_sec=3600, closes_at=closes)
    attempt = vocab["student_client"].post(f"/api/v1/vocab-exams/{exam.id}/start").data
    assert VocabAttempt.objects.get(id=attempt["id"]).deadline_at == closes


@pytest.mark.django_db
def test_attempt_limit_and_window(vocab, tenant):
    client = vocab["student_client"]
    exam = make_exam(tenant, vocab)
    attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
    client.post(f"/api/v1/vocab-attempts/{attempt['id']}/finish")
    blocked = client.post(f"/api/v1/vocab-exams/{exam.id}/start")
    assert blocked.status_code == 400
    assert "Попытки закончились" in str(blocked.data)

    upcoming = make_exam(tenant, vocab, opens_at=timezone.now() + timedelta(days=1))
    assert client.post(f"/api/v1/vocab-exams/{upcoming.id}/start").status_code == 400
    closed = make_exam(tenant, vocab, closes_at=timezone.now() - timedelta(minutes=1))
    assert client.post(f"/api/v1/vocab-exams/{closed.id}/start").status_code == 400

    states = {row["id"]: row["state"] for row in client.get("/api/v1/vocab-exams").data["results"]}
    assert states[str(upcoming.id)] == "upcoming"
    assert states[str(closed.id)] == "closed"
    assert states[str(exam.id)] == "open"


# --- permissions ------------------------------------------------------------------


@pytest.mark.django_db
def test_student_cannot_manage_and_sees_only_own_scope(vocab, tenant):
    client = vocab["student_client"]
    hidden = VocabList.objects.create(tenant=tenant, title="Draft", is_published=False)
    exam = make_exam(tenant, vocab, is_published=False)
    lists = client.get("/api/v1/vocab-lists").data["results"]
    assert [row["id"] for row in lists] == [str(vocab["list"].id)]
    assert lists[0]["word_count"] == len(WORDS)
    assert client.get(f"/api/v1/vocab-lists/{hidden.id}").status_code == 404
    assert client.get(f"/api/v1/vocab-exams/{exam.id}").status_code == 404
    assert client.post("/api/v1/vocab-lists", {"title": "x"}, format="json").status_code == 403
    words = client.post(
        f"/api/v1/vocab-lists/{vocab['list'].id}/words",
        {"term": "x", "translation": "y"},
        format="json",
    )
    assert words.status_code == 403
    assert client.get(f"/api/v1/vocab-lists/{vocab['list'].id}/words").status_code == 200


@pytest.mark.django_db
def test_other_tenant_gets_404(vocab, tenant, other_tenant):
    exam = make_exam(tenant, vocab)
    user = User.objects.create_user(phone="998900000777", password="StrongPass123")
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.STUDENT)
    Student.objects.create(tenant=other_tenant, full_name="Najaf", user=user)
    client = client_for(user, other_tenant)
    assert client.get(f"/api/v1/vocab-exams/{exam.id}").status_code == 404
    assert client.post(f"/api/v1/vocab-exams/{exam.id}/start").status_code == 404
    assert client.get(f"/api/v1/vocab-lists/{vocab['list'].id}").status_code == 404


@pytest.mark.django_db
def test_teacher_creates_exam_only_for_own_group(vocab, tenant):
    other_teacher = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900000555", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    foreign = Group.objects.create(
        tenant=tenant,
        course=vocab["course"],
        name="Foreign",
        teacher=other_teacher,
        capacity=5,
        start_date=date.today(),
        end_date=date.today(),
    )
    payload = {"list": str(vocab["list"].id), "title": "T", "is_published": True}
    teacher = vocab["teacher_client"]
    mine = teacher.post("/api/v1/vocab-exams", {**payload, "group": str(vocab["group"].id)})
    assert mine.status_code == status.HTTP_201_CREATED, mine.data
    course_wide = VocabList.objects.create(tenant=tenant, title="Course", course=vocab["course"])
    for term, translation in WORDS:
        VocabWord.objects.create(
            tenant=tenant, list=course_wide, term=term, translation=translation
        )
    other = teacher.post(
        "/api/v1/vocab-exams",
        {"title": "T", "list": str(course_wide.id), "group": str(foreign.id)},
    )
    assert other.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_choice_exam_needs_four_words(vocab, tenant):
    small = VocabList.objects.create(tenant=tenant, title="Tiny", group=vocab["group"])
    for term in ("a", "b", "c"):
        VocabWord.objects.create(tenant=tenant, list=small, term=term, translation=term)
    response = vocab["teacher_client"].post(
        "/api/v1/vocab-exams",
        {
            "list": str(small.id),
            "group": str(vocab["group"].id),
            "title": "T",
            "is_published": True,
        },
        format="json",
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_teacher_results_table(vocab, tenant):
    exam = make_exam(tenant, vocab)
    client = vocab["student_client"]
    attempt = client.post(f"/api/v1/vocab-exams/{exam.id}/start").data
    client.post(f"/api/v1/vocab-attempts/{attempt['id']}/finish")
    rows = vocab["teacher_client"].get(f"/api/v1/vocab-exams/{exam.id}/results").data
    by_name = {row["student_name"]: row for row in rows}
    assert by_name["Алишер"]["status"] == "done"
    assert by_name["Алишер"]["best_score"] == 0
    assert by_name["Бобур"]["status"] == "not_started"
    assert client.get(f"/api/v1/vocab-exams/{exam.id}/results").status_code == 403


@pytest.mark.django_db
def test_exam_opened_notification_sent_once(vocab, tenant, django_capture_on_commit_callbacks):
    from notifications.models import CenterNotification
    from vocab.services import send_exam_open_notifications

    exam = make_exam(tenant, vocab, opens_at=timezone.now() + timedelta(hours=1))
    with freeze_time(timezone.now() + timedelta(hours=2)):
        with django_capture_on_commit_callbacks(execute=True):
            assert send_exam_open_notifications() == 1
        assert send_exam_open_notifications() == 0
    assert CenterNotification.objects.filter(title="Открыт экзамен по словам").count() == 1
    exam.refresh_from_db()
    assert exam.opened_notified_at is not None


# --- practice (Leitner) -----------------------------------------------------------


@pytest.mark.django_db
def test_practice_queue_review_and_add(vocab, tenant):
    client = vocab["student_client"]
    queue = client.get(f"/api/v1/vocab-practice?list={vocab['list'].id}").data
    assert queue["due_count"] == len(WORDS)
    first = queue["cards"][0]
    known = client.post(
        "/api/v1/vocab-practice/review", {"word_id": first["id"], "known": True}, format="json"
    ).data
    assert known["box"] == 2
    progress = VocabProgress.objects.get(word_id=first["id"])
    assert progress.next_review_at.date() == (timezone.now() + timedelta(days=2)).date()
    assert client.get("/api/v1/vocab-practice").data["due_count"] == len(WORDS) - 1

    unknown = client.post(
        "/api/v1/vocab-practice/review", {"word_id": first["id"], "known": False}, format="json"
    ).data
    assert unknown["box"] == 1
    added = client.post("/api/v1/vocab-practice/add", {"word_ids": [first["id"]]}, format="json")
    assert added.data == {"added": 1}
    assert client.get("/api/v1/vocab-practice").data["due_count"] == len(WORDS)


@pytest.mark.django_db
def test_learned_count_uses_top_box(vocab, tenant):
    word = vocab["list"].words.first()
    VocabProgress.objects.create(tenant=tenant, student=vocab["student"], word=word, box=5)
    row = vocab["student_client"].get("/api/v1/vocab-lists").data["results"][0]
    assert row["learned_count"] == 1


@pytest.mark.django_db
def test_practice_cannot_touch_foreign_words(vocab, tenant):
    hidden = VocabList.objects.create(tenant=tenant, title="Hidden", is_published=False)
    word = VocabWord.objects.create(tenant=tenant, list=hidden, term="x", translation="y")
    response = vocab["student_client"].post(
        "/api/v1/vocab-practice/review", {"word_id": str(word.id), "known": True}, format="json"
    )
    assert response.status_code == 404


# --- CSV import ---------------------------------------------------------------------


@pytest.mark.django_db
def test_csv_import(vocab, tenant):
    csv_text = (
        "term;translation;example\nbook;книга;A good book\napple;яблоко\nbroken\n\nmilk;молоко\n"
    )
    upload = SimpleUploadedFile("words.csv", csv_text.encode("cp1251"), content_type="text/csv")
    response = vocab["teacher_client"].post(
        f"/api/v1/vocab-lists/{vocab['list'].id}/import", {"file": upload}, format="multipart"
    )
    assert response.status_code == 200, response.data
    assert response.data["created"] == 2
    assert response.data["skipped"] == 1
    assert response.data["errors"][0]["line"] == 4
    book = VocabWord.objects.get(list=vocab["list"], term="book")
    assert book.translation == "книга" and book.example == "A good book"


@pytest.mark.django_db
def test_vocab_lists_are_ordered_for_pagination(vocab, tenant):
    import warnings

    from django.core.paginator import UnorderedObjectListWarning

    make_exam(tenant, vocab)
    with warnings.catch_warnings():
        warnings.simplefilter("error", UnorderedObjectListWarning)
        for client in (vocab["teacher_client"], vocab["student_client"]):
            assert client.get("/api/v1/vocab-lists").status_code == 200
            assert client.get("/api/v1/vocab-exams").status_code == 200


# --- practice exercises: multiple choice and «make a sentence» ---------------------


@pytest.mark.django_db
def test_practice_cards_get_exercises_by_box(vocab, tenant):
    words = list(vocab["list"].words.order_by("order"))
    VocabProgress.objects.create(tenant=tenant, student=vocab["student"], word=words[1], box=2)
    VocabProgress.objects.create(tenant=tenant, student=vocab["student"], word=words[2], box=3)
    VocabProgress.objects.filter(student=vocab["student"]).update(
        next_review_at=timezone.now() - timedelta(days=1)
    )
    cards = vocab["student_client"].get("/api/v1/vocab-practice").data["cards"]
    by_id = {card["id"]: card["exercise"] for card in cards}

    choice = by_id[str(words[0].id)]
    assert choice["mode"] == "choice" and choice["prompt"] == words[0].term
    assert choice["answer"] == words[0].translation and len(choice["options"]) == 4
    assert choice["answer"] in choice["options"] and len(set(choice["options"])) == 4

    reverse = by_id[str(words[1].id)]
    assert reverse["mode"] == "reverse" and reverse["prompt"] == words[1].translation
    assert reverse["answer"] == words[1].term and reverse["answer"] in reverse["options"]

    sentence = by_id[str(words[2].id)]
    assert sentence == {"mode": "sentence", "prompt": words[2].term, "options": [], "answer": ""}


def test_too_few_words_fall_back_to_flashcards():
    import random

    from vocab.services import _options

    rng = random.Random(1)
    assert _options("quyosh", ["oy", "yulduz"], rng) is None  # only 2 others: no 4 options
    options = _options("quyosh", ["oy", "yulduz", "osmon", "Quyosh"], rng)
    assert sorted(options) == ["osmon", "oy", "quyosh", "yulduz"]  # duplicate of the answer dropped


@pytest.mark.django_db
def test_sentence_check_without_ai_records_progress(vocab, tenant):
    word = vocab["list"].words.order_by("order").first()
    client = vocab["student_client"]
    good = client.post(
        "/api/v1/ai/vocab-sentence",
        {"word_id": str(word.id), "sentence": f"I like my {word.term} very much", "language": "en"},
        format="json",
    )
    assert good.status_code == 200, good.data
    assert good.data["correct"] is True and good.data["demo"] is True
    assert good.data["box"] == 2

    bad = client.post(
        "/api/v1/ai/vocab-sentence",
        {"word_id": str(word.id), "sentence": "Hello there friend", "language": "en"},
        format="json",
    )
    assert bad.data["correct"] is False and bad.data["box"] == 1
    assert word.term in bad.data["feedback"]


@pytest.mark.django_db
def test_sentence_check_uses_ai_verdict_and_hides_foreign_words(
    vocab, tenant, monkeypatch, settings
):
    import httpx

    from ai import providers

    settings.AI_API_KEY = "test-key"
    settings.AI_CACHE_SECONDS = 0
    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        verdict = {
            "correct": True,
            "feedback": "Good use of the word.",
            "corrected": "I read a good book.",
            "example": "This book is new.",
        }
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(verdict)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    word = vocab["list"].words.order_by("order").first()
    response = vocab["student_client"].post(
        "/api/v1/ai/vocab-sentence",
        {"word_id": str(word.id), "sentence": "I reads a good book", "language": "en"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert response.data["corrected"] == "I read a good book." and response.data["demo"] is False
    assert "I reads a good book" in json.dumps(sent[0], ensure_ascii=False)

    hidden = VocabList.objects.create(tenant=tenant, title="Hidden", is_published=False)
    foreign = VocabWord.objects.create(tenant=tenant, list=hidden, term="x", translation="y")
    response = vocab["student_client"].post(
        "/api/v1/ai/vocab-sentence",
        {"word_id": str(foreign.id), "sentence": "x x x"},
        format="json",
    )
    assert response.status_code == 404
