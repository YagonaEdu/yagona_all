import io
import json
import zipfile
from datetime import date

import httpx
import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from rest_framework.test import APIClient

from academics.models import Enrollment
from ai import attachments, providers
from ai.models import TutorChat
from students.models import Student
from tenants.models import Membership
from users.models import User

API = "/api/v1/ai/tutor"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture(autouse=True)
def _isolated(monkeypatch):
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)


@pytest.fixture
def learner(tenant, academic_setup):
    _course, group, _room = academic_setup
    user = User.objects.create_user(phone="998901000011", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(
        tenant=tenant, full_name="Aziza Rahimova", phone="+998901234500", user=user
    )
    Enrollment.objects.create(tenant=tenant, student=student, group=group, joined_at=date.today())
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return {"student": student, "client": client}


@pytest.fixture
def gemini(monkeypatch):
    sent = []

    def handler(request):
        sent.append(json.loads(request.content))
        reply = {"reply": "Rasmda 2 ta tenglama bor.", "suggestions": [], "link": "none"}
        return httpx.Response(
            200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(reply)}]}}]}
        )

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    return sent


def docx_bytes(text):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(
            "word/document.xml",
            f"<w:document><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>",
        )
    return buffer.getvalue()


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_photo_goes_to_the_model_and_only_its_name_is_kept(learner, gemini):
    photo = SimpleUploadedFile("daftar.png", PNG, content_type="image/png")
    response = learner["client"].post(
        API, {"file": photo, "text": "Tekshirib ber", "language": "uz"}, format="multipart"
    )
    assert response.status_code == 200, response.data
    parts = gemini[0]["contents"][0]["parts"]
    assert parts[0]["inline_data"]["mime_type"] == "image/png"
    assert 'type="image"' in parts[-1]["text"] and "Tekshirib ber" in parts[-1]["text"]

    chat = TutorChat.objects.get(id=response.data["chat"]["id"])
    assert chat.messages[0] == {
        "role": "user",
        "text": "Tekshirib ber",
        "attachment": {"name": "daftar.png", "kind": "image"},
    }
    assert "iVBOR" not in json.dumps(chat.messages)  # the photo itself is not stored


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_docx_and_code_become_text_and_empty_question_gets_a_default(learner, gemini):
    essay = SimpleUploadedFile("essay.docx", docx_bytes("My hometown is Samarkand."))
    response = learner["client"].post(API, {"file": essay, "language": "ru"}, format="multipart")
    assert response.status_code == 200, response.data
    text = gemini[0]["contents"][0]["parts"][-1]["text"]
    assert "My hometown is Samarkand." in text and "Проанализируй этот файл" in text
    assert "inline_data" not in json.dumps(gemini[0])

    code = SimpleUploadedFile("main.py", b"print('salom')\n")
    chat_id = response.data["chat"]["id"]
    response = learner["client"].post(
        API, {"file": code, "text": "Xato qayerda?", "chat": chat_id}, format="multipart"
    )
    assert response.status_code == 200, response.data
    assert "print('salom')" in gemini[1]["contents"][0]["parts"][-1]["text"]
    assert response.data["chat"]["count"] == 4


@pytest.mark.django_db
def test_unsupported_and_too_big_files_are_rejected(learner, monkeypatch):
    exe = SimpleUploadedFile("game.exe", b"MZ\x90\x00" + b"\x00" * 50)
    response = learner["client"].post(API, {"file": exe, "text": "?"}, format="multipart")
    assert response.status_code == 400 and "file" in response.data["details"]

    monkeypatch.setattr(attachments, "MAX_FILE_BYTES", 10)
    big = SimpleUploadedFile("big.txt", b"a" * 50)
    response = learner["client"].post(API, {"file": big, "text": "?"}, format="multipart")
    assert response.status_code == 400
    assert not TutorChat.objects.exists()


def test_pdf_is_sent_as_a_file():
    pdf = attachments.read_attachment(SimpleUploadedFile("task.pdf", b"%PDF-1.7\n..."))
    images, lines = attachments.for_model(pdf)
    assert images == [(b"%PDF-1.7\n...", "application/pdf")]
    assert 'type="pdf"' in lines[0]
