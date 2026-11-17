import json
from datetime import date

import httpx
import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from academics.models import Enrollment
from ai import providers, tutor
from ai.models import MistakeRecord, NotebookCheck
from students.models import Student
from tenants.models import Membership
from users.models import User

API = "/api/v1/ai/tutor"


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
def learner(tenant, academic_setup):
    _course, group, _room = academic_setup
    user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(
        tenant=tenant, full_name="Alisher Karimov", phone="+998901234567", user=user
    )
    Enrollment.objects.create(tenant=tenant, student=student, group=group, joined_at=date.today())
    check = NotebookCheck.objects.create(tenant=tenant, student=student, group=group, max_score=5)
    MistakeRecord.objects.create(
        tenant=tenant,
        student=student,
        notebook_check=check,
        topic="Chiziqli tenglamalar",
        mistake_type="sign_error",
    )
    return {"student": student, "client": client_for(user, tenant)}


@pytest.mark.django_db
def test_start_is_personal_and_free(learner, monkeypatch):
    calls = []
    monkeypatch.setattr(
        providers,
        "TRANSPORT",
        httpx.MockTransport(lambda r: calls.append(1) or httpx.Response(500)),
    )
    body = learner["client"].get(f"{API}?language=uz").data
    assert body["greeting"].startswith("Salom, Alisher!")
    assert any("Chiziqli tenglamalar" in item for item in body["suggestions"])
    assert body["context"]["weak_topics"] == ["Chiziqli tenglamalar"]
    assert calls == []  # the start screen never spends model quota


@pytest.mark.django_db
def test_demo_reply(learner):
    response = learner["client"].post(
        API, {"messages": [{"role": "user", "text": "Tenglamani tushuntiring"}]}, format="json"
    )
    assert response.status_code == 200, response.data
    assert response.data["demo"] is True and response.data["reply"]
    assert response.data["link"] == "math"


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_reply_uses_context_but_not_private_data(learner, monkeypatch):
    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        reply = {
            "reply": "Keling, birinchi qadamni birga qilamiz. " + "x" * 3000,
            "suggestions": ["Yana misol bering", "", "Test qiling", "4th", "5th"],
            "link": "nowhere",
        }
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    history = [
        {"role": "user", "text": "Salom"},
        {"role": "assistant", "text": "Salom! Nima o‘rganamiz?"},
        {"role": "user", "text": "3x - 7 = 2x + 5 ni yeching"},
    ]
    response = learner["client"].post(API, {"messages": history, "language": "uz"}, format="json")
    assert response.status_code == 200, response.data
    body = response.data
    assert len(body["reply"]) <= tutor.MAX_REPLY_CHARS
    assert body["suggestions"] == ["Yana misol bering", "Test qiling", "4th"]
    assert body["link"] == "none" and body["demo"] is False
    sent_text = json.dumps(sent[0], ensure_ascii=False)
    assert "Chiziqli tenglamalar" in sent_text and "3x - 7 = 2x + 5" in sent_text
    assert "Karimov" not in sent_text and "998901234567" not in sent_text
    system = sent[0]["systemInstruction"]["parts"][0]["text"]
    assert "Answer ANY question" in system and "CONTENT" in system
    assert "detect the language of the student's LAST message" in system
    assert "<student_profile>" in sent_text
    assert "Yagona AI" in system and "LaTeX" in system
    assert body["lab"][0]["result"] == "x = 12"  # Yagona Lab solved 3x - 7 = 2x + 5
    assert "x = 12" in sent_text


@pytest.mark.django_db
def test_only_students_and_last_message_from_student(learner, api_client):
    assert api_client.get(API).status_code == 403
    bad = learner["client"].post(
        API, {"messages": [{"role": "assistant", "text": "hi"}]}, format="json"
    )
    assert bad.status_code == 400
    assert learner["client"].post(API, {"messages": []}, format="json").status_code == 400


def test_history_is_trimmed():
    messages = [{"role": "user", "text": "q" * 5000}] * 30
    history = tutor.clean_history(messages)
    assert len(history) == tutor.MAX_MESSAGES
    assert all(len(item["text"]) <= tutor.MAX_MESSAGE_CHARS for item in history)


def test_lab_solves_exactly():
    from ai import math_tools

    assert [i["result"] for i in math_tools.run("3x − 5 = 10")] == ["x = 5"]
    assert math_tools.run("x² - 5x + 6 = 0")[0]["result"] == r"x_1 = 2,\ x_2 = 3"
    assert math_tools.run("x^2 + 1 = 0")[0]["result"].startswith(r"\varnothing")
    assert math_tools.run("2(x+3) = 2x + 6")[0]["result"] == r"x \in \mathbb{R}"
    assert math_tools.run("(3/4 + 1/2) * 8")[0]["result"] == "10"
    assert math_tools.run("Salom, qalaysan?") == []
    assert math_tools.run("__import__('os') = 1") == []


CHATS = "/api/v1/ai/tutor/chats"


def ask(learner, text, chat=None):
    body = {"messages": [{"role": "user", "text": text}]}
    if chat:
        body["chat"] = chat
    return learner["client"].post(API, body, format="json")


@pytest.mark.django_db
def test_chat_is_saved_and_continued(learner):
    first = ask(learner, "2x + 3 = 11 tenglamani qanday yechaman?")
    assert first.status_code == 200
    chat = first.json()["chat"]
    assert chat["title"].startswith("2x + 3 = 11")
    assert chat["count"] == 2

    second = ask(learner, "Rahmat, yana bitta misol", chat=chat["id"])
    assert second.json()["chat"]["id"] == chat["id"]
    assert second.json()["chat"]["count"] == 4

    listed = learner["client"].get(CHATS).json()["results"]
    assert [row["id"] for row in listed] == [chat["id"]]
    opened = learner["client"].get(f"{CHATS}/{chat['id']}").json()
    assert [m["role"] for m in opened["messages"]] == ["user", "assistant", "user", "assistant"]
    assert opened["title"] == chat["title"]


@pytest.mark.django_db
def test_chat_rename_delete_and_privacy(learner, tenant):
    chat_id = ask(learner, "Salom").json()["chat"]["id"]
    renamed = learner["client"].patch(f"{CHATS}/{chat_id}", {"title": "Algebra"}, format="json")
    assert renamed.status_code == 200 and renamed.json()["title"] == "Algebra"

    other_user = User.objects.create_user(phone="998901000002", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=other_user, role=Membership.Role.STUDENT)
    Student.objects.create(
        tenant=tenant, full_name="Boshqa", phone="+998901234568", user=other_user
    )
    other = client_for(other_user, tenant)
    assert other.get(CHATS).json()["results"] == []
    assert other.get(f"{CHATS}/{chat_id}").status_code == 404
    reply = other.post(
        API, {"messages": [{"role": "user", "text": "x"}], "chat": chat_id}, format="json"
    )
    assert reply.status_code == 404

    assert learner["client"].delete(f"{CHATS}/{chat_id}").status_code == 204
    assert learner["client"].get(CHATS).json()["results"] == []


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_tutor_analyses_the_students_homework_and_grades(learner, academic_setup, monkeypatch):
    from datetime import timedelta

    from django.utils import timezone

    from homework.models import Homework, HomeworkSubmission

    _course, group, _room = academic_setup
    now = timezone.now()
    Homework.objects.create(
        tenant=group.tenant,
        group=group,
        title="Essay My hometown",
        description="Write 150 words about your city.",
        due_at=now + timedelta(days=1),
        max_score=10,
        is_published=True,
    )
    done = Homework.objects.create(
        tenant=group.tenant,
        group=group,
        title="Past Simple test",
        due_at=now - timedelta(days=3),
        max_score=10,
        is_published=True,
    )
    HomeworkSubmission.objects.create(
        tenant=group.tenant,
        homework=done,
        student=learner["student"],
        status=HomeworkSubmission.Status.GRADED,
        score=6,
        submitted_at=now - timedelta(days=4),
        feedback="Irregular verbs again",
    )

    profile = tutor.analysis(learner["student"])
    assert profile["subjects"] == ["English"]
    assert [hw["title"] for hw in profile["open_homework"]] == ["Essay My hometown"]
    assert profile["open_homework"][0]["task"].startswith("Write 150 words")
    assert profile["recent_grades"][0]["percent"] == 60
    assert profile["average_by_subject"]["English"]["average_percent"] == 60
    assert profile["weak_topics"][0]["topic"] == "Chiziqli tenglamalar"

    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        reply = {"reply": "Tahlil", "suggestions": [], "link": "homework"}
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    response = ask(learner, "Menda uy vazifasi bor, tahlil qil")
    assert response.status_code == 200
    sent_text = json.dumps(sent[0], ensure_ascii=False)
    assert "Write 150 words about your city." in sent_text
    assert "Irregular verbs again" in sent_text
    assert "Karimov" not in sent_text and "998901234567" not in sent_text
