import json
from datetime import date, timedelta

import httpx
import pytest
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Enrollment, Group
from ai import digest, generator, providers
from ai.models import MistakeRecord, NotebookCheck
from homework.models import Homework
from students.models import Student
from tenants.models import Membership
from users.models import User
from vocab.models import VocabList, VocabProgress, VocabWord

API = "/api/v1/ai"


@pytest.fixture(autouse=True)
def _isolated(monkeypatch):
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def school(tenant, academic_setup, teacher_membership, owner):
    course, group, _room = academic_setup
    user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name="Alisher Karimov", user=user)
    Enrollment.objects.create(tenant=tenant, student=student, group=group, joined_at=date.today())
    check = NotebookCheck.objects.create(tenant=tenant, student=student, group=group, max_score=5)
    for kind in ("sign_error", "sign_error", "arithmetic"):
        MistakeRecord.objects.create(
            tenant=tenant,
            student=student,
            notebook_check=check,
            topic="Chiziqli tenglamalar",
            mistake_type=kind,
        )
    return {
        "course": course,
        "group": group,
        "student": student,
        "owner": client_for(owner, tenant),
        "teacher": client_for(teacher_membership.user, tenant),
        "student_client": client_for(user, tenant),
    }


# --- answer checking -------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "answer", "verified", "fixed"),
    [
        ("Tenglamani yeching: 7 - 2(3x - 1) = 3 - 5x", "x = -2", False, "x = 6"),
        ("Решите: 2x + 1 = 7", "x = 3", True, "x = 3"),
        ("Solve 3x = 1", "x = 0.5", False, "x = 1/3"),
        ("Solve: 4(x+1) = 2x − 6", "x = −5", True, "x = −5"),
        ("x^2 = 4", "x = 2", None, "x = 2"),
        ("Write an essay about spring", "", None, ""),
        ("__import__('os').system('x') = 1", "x = 1", None, "x = 1"),
        ("Yeching: 4(x - 2) - 3(2x + 1) = 5 - 2x", "x = -6", False, "∅"),
        ("Yeching: 2(x + 1) = 2x + 2", "x = 1", False, "x ∈ ℝ"),
    ],
)
def test_verify_corrects_wrong_linear_answers(text, answer, verified, fixed):
    task = generator.verify({"text": text, "answer": answer})
    assert task["verified"] is verified
    assert task["answer"] == fixed


def test_template_equations_are_correct():
    result = generator.template(["Chiziqli tenglamalar"], count=6, language="uz", seed=7)
    assert len(result["tasks"]) == 6
    assert all(generator.verify(task)["verified"] is True for task in result["tasks"])
    assert "x =" not in generator.homework_description(result)  # answers stay with the teacher
    assert generator.answer_key(result).startswith("1) x =")


# --- generator API -----------------------------------------------------------------------------


@pytest.mark.django_db
def test_generator_uses_group_weak_topics_in_demo(school):
    response = school["teacher"].post(
        f"{API}/homework-generator", {"group": str(school["group"].id), "count": 4}, format="json"
    )
    assert response.status_code == 200, response.data
    body = response.data
    assert body["demo"] is True and body["topics"] == ["Chiziqli tenglamalar"]
    assert len(body["tasks"]) == 4 and all(task["verified"] for task in body["tasks"])
    assert body["description"].count("\n") == 4 and body["answer_key"]


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_generator_prompt_and_wrong_answer_fixed(school, monkeypatch):
    sent = []
    reply = {
        "title": "Mashqlar",
        "intro": "Yeching.",
        "tasks": [
            {"text": "Tenglamani yeching: 7 - 2(3x - 1) = 3 - 5x", "answer": "x = -2", "hint": "h"},
            {"text": "Tenglamani yeching: 2x = 8", "answer": "x = 4", "hint": "h"},
            "garbage",
        ],
    }

    def handler(request):
        sent.append(json.loads(request.content))
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    response = school["teacher"].post(
        f"{API}/homework-generator",
        {"student": str(school["student"].id), "count": 3, "language": "uz"},
        format="json",
    )
    assert response.status_code == 200, response.data
    tasks = response.data["tasks"]
    assert [task["verified"] for task in tasks] == [False, True]
    assert tasks[0]["answer"] == "x = 6" and tasks[0]["ai_answer"] == "x = -2"
    system = sent[0]["systemInstruction"]["parts"][0]["text"]
    assert "Chiziqli tenglamalar" in system and "sign_error" in system
    assert "Alisher" not in json.dumps(sent)


@pytest.mark.django_db
def test_generator_needs_topics_and_scope(school, tenant):
    empty = Group.objects.create(
        tenant=tenant, course=school["course"], name="Empty", teacher=school["group"].teacher
    )
    response = school["teacher"].post(
        f"{API}/homework-generator", {"group": str(empty.id)}, format="json"
    )
    assert response.status_code == 400
    manual = school["teacher"].post(
        f"{API}/homework-generator",
        {"group": str(empty.id), "topics": ["Present Simple"], "count": 3},
        format="json",
    )
    assert manual.status_code == 200 and manual.data["topics"] == ["Present Simple"]

    other = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900005566", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    foreign = client_for(other.user, tenant).post(
        f"{API}/homework-generator", {"group": str(school["group"].id)}, format="json"
    )
    assert foreign.status_code == 404
    assert (
        school["student_client"]
        .post(f"{API}/homework-generator", {"group": str(school["group"].id)}, format="json")
        .status_code
        == 403
    )
    weak = school["teacher"].get(f"{API}/groups/{school['group'].id}/weak-topics")
    assert weak.data["topics"][0] == {"topic": "Chiziqli tenglamalar", "count": 3, "students": 1}


# --- digests -----------------------------------------------------------------------------------


@pytest.mark.django_db
def test_owner_digest_demo_and_roles(school):
    response = school["owner"].get(f"{API}/digest/owner?language=ru")
    assert response.status_code == 200, response.data
    body = response.data
    assert body["demo"] is True and body["headline"]
    assert len(body["insights"]) == 3 and 1 <= len(body["actions"]) <= 3
    assert body["facts"]["active_students"] == 1
    assert body["facts"]["weak_topics"] == ["Chiziqli tenglamalar"]
    assert school["teacher"].get(f"{API}/digest/owner").status_code == 403
    assert school["student_client"].get(f"{API}/digest/owner").status_code == 403


@pytest.mark.django_db
def test_student_digest_lists_what_to_repeat(school, tenant):
    vocab = VocabList.objects.create(
        tenant=tenant, group=school["group"], title="Unit 3", is_published=True
    )
    words = [
        VocabWord.objects.create(tenant=tenant, list=vocab, term=term, translation="t", order=i)
        for i, term in enumerate(["apple", "bridge", "castle"])
    ]
    VocabProgress.objects.create(
        tenant=tenant,
        student=school["student"],
        word=words[0],
        box=1,
        next_review_at=timezone.now() - timedelta(hours=1),
        last_reviewed_at=timezone.now() - timedelta(days=2),
    )
    Homework.objects.create(
        tenant=tenant,
        group=school["group"],
        title="Essay",
        due_at=timezone.now() - timedelta(days=1),
        is_published=True,
    )
    response = school["student_client"].get(f"{API}/digest/student?language=en")
    assert response.status_code == 200, response.data
    body = response.data
    facts = body["facts"]
    assert facts["vocab"] == [{"list": "Unit 3", "words": 3}]
    assert facts["hard_words"] == ["apple"]
    assert facts["homework"] == [{"title": "Essay", "overdue": True}]
    assert facts["weak_topics"] == ["Chiziqli tenglamalar"]
    assert body["greeting"].startswith("Hi Alisher")
    assert [step["link"] for step in body["steps"]] == ["homework", "vocab", "math"]
    assert school["owner"].get(f"{API}/digest/student").status_code == 403


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_digest_falls_back_to_template_when_ai_fails(school, monkeypatch):
    monkeypatch.setattr(providers, "QUICK_RETRY_DELAY", 0)
    monkeypatch.setattr(
        providers, "TRANSPORT", httpx.MockTransport(lambda request: httpx.Response(503))
    )
    body = school["student_client"].get(f"{API}/digest/student?language=uz").data
    assert body["ai_available"] is False and body["steps"]
    owner = school["owner"].get(f"{API}/digest/owner?language=uz").data
    assert owner["ai_available"] is False and owner["insights"]


def test_normalizers_survive_garbage():
    fallback = {"headline": "h", "insights": ["a"], "actions": ["b"]}
    assert digest.normalize_owner("nonsense", fallback) == fallback
    student_fallback = {"greeting": "g", "steps": [{"title": "t"}], "motivation": "m"}
    out = digest.normalize_student(
        {"steps": [{"title": "Go", "link": "evil"}, 5]}, student_fallback
    )
    assert out["steps"] == [{"title": "Go", "detail": "", "link": "vocab"}]


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key", AI_FALLBACK_MODEL="")
def test_generator_falls_back_to_checked_template(school, monkeypatch):
    monkeypatch.setattr(providers, "QUICK_RETRY_DELAY", 0)
    monkeypatch.setattr(
        providers, "TRANSPORT", httpx.MockTransport(lambda request: httpx.Response(503))
    )
    response = school["teacher"].post(
        f"{API}/homework-generator", {"group": str(school["group"].id), "count": 3}, format="json"
    )
    assert response.status_code == 200
    assert response.data["ai_available"] is False and response.data["demo"] is False
    assert all(task["verified"] for task in response.data["tasks"])


@pytest.mark.django_db
def test_group_weak_topics_do_not_mix_subjects(school, tenant):
    """A math mistake of a student who also studies English must not show up in English."""
    english = Group.objects.create(
        tenant=tenant, course=school["course"], name="English B1", teacher=school["group"].teacher
    )
    Enrollment.objects.create(
        tenant=tenant, student=school["student"], group=english, joined_at=date.today()
    )
    NotebookCheck.objects.update(group=school["group"])
    assert generator.group_weak_topics(english) == []
    assert generator.group_weak_topics(school["group"])[0]["topic"] == "Chiziqli tenglamalar"
    response = school["teacher"].post(
        f"{API}/homework-generator", {"group": str(english.id)}, format="json"
    )
    assert response.status_code == 400  # no English weak topics yet: ask for a topic
    for_student = school["teacher"].post(
        f"{API}/homework-generator",
        {"group": str(english.id), "student": str(school["student"].id)},
        format="json",
    )
    assert for_student.status_code == 400


@pytest.mark.django_db
def test_check_gets_the_right_group(school, tenant):
    from django.core.files.uploadedfile import SimpleUploadedFile

    jpeg = b"\xff\xd8\xff\xe0" + b"\x00" * 64

    def check(**extra):
        data = {"image": SimpleUploadedFile("p.jpg", jpeg, "image/jpeg"), "task": "x", **extra}
        return school["teacher"].post(f"{API}/notebook-checks", data, format="multipart")

    one = check(student=str(school["student"].id))
    assert one.status_code == 201 and one.data["group_name"] == school["group"].name

    english = Group.objects.create(
        tenant=tenant, course=school["course"], name="English B1", teacher=school["group"].teacher
    )
    Enrollment.objects.create(
        tenant=tenant, student=school["student"], group=english, joined_at=date.today()
    )
    two = check(student=str(school["student"].id))
    assert two.status_code == 201 and two.data["group"] is None  # ambiguous: not guessed
    chosen = check(student=str(school["student"].id), group=str(english.id))
    assert chosen.data["group_name"] == "English B1"
    stranger = Group.objects.create(tenant=tenant, course=school["course"], name="Not theirs")
    assert check(student=str(school["student"].id), group=str(stranger.id)).status_code == 404


def test_generator_accepts_renamed_task_keys():
    raw = {"exercises": [{"question": "Solve 2x = 4", "solution": "x = 2", "tip": "divide"}]}
    result = generator.normalize(raw, topics=["Equations"], count=3, language="en")
    assert result["tasks"][0]["text"] == "Solve 2x = 4"
    assert result["tasks"][0]["answer"] == "x = 2" and result["tasks"][0]["verified"] is True


@pytest.mark.django_db
def test_student_weak_topics_can_be_limited_to_a_group(school, tenant):
    english = Group.objects.create(
        tenant=tenant, course=school["course"], name="English B1", teacher=school["group"].teacher
    )
    url = f"{API}/students/{school['student'].id}/weak-topics"
    assert school["teacher"].get(url).data["topics"][0]["topic"] == "Chiziqli tenglamalar"
    assert school["teacher"].get(f"{url}?group={english.id}").data["topics"] == []



@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key", AI_FALLBACK_MODEL="")
def test_generator_says_try_again_for_topics_without_a_real_template(school, monkeypatch):
    monkeypatch.setattr(providers, "QUICK_RETRY_DELAY", 0)
    monkeypatch.setattr(
        providers, "TRANSPORT", httpx.MockTransport(lambda request: httpx.Response(503))
    )
    response = school["teacher"].post(
        f"{API}/homework-generator",
        {"group": str(school["group"].id), "topics": ["Past Simple"], "count": 3},
        format="json",
    )
    assert response.status_code == 503 and response.data["code"] == "ai_unavailable"
