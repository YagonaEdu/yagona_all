import json
from datetime import date, timedelta

import httpx
import pytest
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import Enrollment, Group
from ai import providers
from ai.models import AIUsage, MistakeRecord, NotebookCheck
from ai.notebook import normalize, sniff_image
from homework.models import Homework, HomeworkSubmission, SubmissionFile
from students.models import Student
from tenants.models import Membership
from users.models import User

API = "/api/v1/ai"
JPEG = b"\xff\xd8\xff\xe0" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
WEBP = b"RIFF\x24\x00\x00\x00WEBPVP8 " + b"\x00" * 64

MODEL_REPLY = """Mana tekshiruv natijasi:
```json
{
  "recognized_text": "2x + 3 = 11\\n2x = 14\\nx = 7",
  "verdict": "partial",
  "score": "2,7",
  "summary": "Usul to'g'ri, ishora xatosi bor.",
  "mistakes": [
    {"where": "2-qator", "error": "3 o'tganda ishora o'zgarmagan", "fix": "2x = 8",
     "type": "sign_error"},
    {"where": "Javob", "error": "Natija noto'g'ri", "fix": "x = 4", "type": "nonsense"},
    {"where": "", "error": ""}
  ],
  "strengths": ["Tartibli yozgan", "", "Tenglamani to'g'ri ko'chirgan"],
  "next_steps": ["Ishora mavzusini takrorlash"],
  "topic": "Chiziqli tenglamalar",
  "confidence": 0.9,
}
```"""


@pytest.fixture(autouse=True)
def _isolated(settings, tmp_path, monkeypatch):
    settings.MEDIA_ROOT = tmp_path
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)
    yield
    cache.clear()


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def photo(content=JPEG, name="page.jpg", content_type="image/jpeg"):
    return SimpleUploadedFile(name, content, content_type=content_type)


def gemini(text, tokens=(900, 150)):
    def handler(request):
        handler.calls.append(json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": text}]}}],
                "usageMetadata": {
                    "promptTokenCount": tokens[0],
                    "candidatesTokenCount": tokens[1],
                },
            },
        )

    handler.calls = []
    return handler


@pytest.fixture
def world(tenant, academic_setup, teacher_membership, owner):
    course, group, _ = academic_setup
    student_user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=student_user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name="Alisher Karimov", user=student_user)
    classmate = Student.objects.create(tenant=tenant, full_name="Bobur Aliyev")
    for item in (student, classmate):
        Enrollment.objects.create(tenant=tenant, student=item, group=group, joined_at=date.today())

    other_teacher = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900000555", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    foreign_group = Group.objects.create(
        tenant=tenant, course=course, name="Foreign", teacher=other_teacher
    )
    stranger = Student.objects.create(tenant=tenant, full_name="Stranger")
    Enrollment.objects.create(
        tenant=tenant, student=stranger, group=foreign_group, joined_at=date.today()
    )
    accountant = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900000777", password="StrongPass123"),
        role=Membership.Role.ACCOUNTANT,
    )
    return {
        "group": group,
        "student": student,
        "classmate": classmate,
        "stranger": stranger,
        "teacher": client_for(teacher_membership.user, tenant),
        "other_teacher": client_for(other_teacher.user, tenant),
        "student_client": client_for(student_user, tenant),
        "owner": client_for(owner, tenant),
        "accountant": client_for(accountant.user, tenant),
    }


def submitted_work(tenant, group, student, *, max_score=10, with_photo=True):
    homework = Homework.objects.create(
        tenant=tenant,
        group=group,
        title="Tenglamalar",
        description="2x + 3 = 11 ni yeching",
        due_at=timezone.now() + timedelta(days=2),
        max_score=max_score,
        is_published=True,
        published_at=timezone.now(),
    )
    submission = HomeworkSubmission.objects.create(
        tenant=tenant,
        homework=homework,
        student=student,
        status=HomeworkSubmission.Status.SUBMITTED,
        submitted_at=timezone.now(),
        attempt=1,
    )
    if with_photo:
        SubmissionFile.objects.create(
            tenant=tenant,
            submission=submission,
            file=SimpleUploadedFile("work.png", PNG),
            original_name="work.png",
            size=len(PNG),
            content_type="image/png",
        )
    return submission


def create_check(client, **fields):
    data = {"image": photo(), "task": "2x + 3 = 11", "max_score": "5", "language": "uz"}
    data.update(fields)
    data = {key: value for key, value in data.items() if value is not None}
    return client.post(f"{API}/notebook-checks", data, format="multipart")


# --- parsing and normalising -------------------------------------------------------------------


def test_sniff_image_by_magic_bytes():
    assert sniff_image(JPEG) == "image/jpeg"
    assert sniff_image(PNG) == "image/png"
    assert sniff_image(WEBP) == "image/webp"
    assert sniff_image(b"%PDF-1.4") is None
    assert sniff_image(b"GIF89a....") is None


def test_normalize_fills_gaps_and_clamps():
    result = normalize(
        {
            "score": 17,
            "mistakes": [{"error": "x" * 900, "type": "ARITHMETIC"}] * 9,
            "strengths": "Yaxshi",
            "confidence": "high",
        },
        max_score=5,
    )
    assert result["score"] == 5 and result["verdict"] == "correct"
    assert len(result["mistakes"]) == 6
    assert len(result["mistakes"][0]["error"]) == 300
    assert result["mistakes"][0]["type"] == "arithmetic"
    assert result["strengths"] == ["Yaxshi"]
    assert result["confidence"] == 0.5 and result["needs_teacher_review"] is True
    assert result["recognized_text"] == "" and result["next_steps"] == []


def test_normalize_unreadable_and_garbage():
    unreadable = normalize({"verdict": "unreadable", "score": 4, "confidence": 0.95}, max_score=5)
    assert unreadable["score"] == 0 and unreadable["needs_teacher_review"] is True
    assert unreadable["confidence"] <= 0.3
    assert normalize("garbage", max_score=5)["verdict"] == "unreadable"
    assert normalize({"score": 0, "confidence": 0.9}, max_score=5)["verdict"] == "wrong"
    whole = normalize({"score": 7.4, "verdict": "partial", "confidence": 1}, max_score=10, step=1)
    assert whole["score"] == 7 and whole["needs_teacher_review"] is False


# --- demo mode --------------------------------------------------------------------------------


@pytest.mark.django_db
def test_demo_check_creates_result_and_mistakes(world):
    response = create_check(
        world["teacher"], student=str(world["student"].id), language="ru", max_score="5"
    )
    assert response.status_code == 201, response.data
    body = response.data
    assert body["is_demo"] is True
    assert body["ai_score"] == 3.0 and body["max_score"] == 5.0
    assert body["result"]["verdict"] == "partial"
    assert body["topic"] == "Линейные уравнения"
    assert body["student_name"] == "Alisher Karimov"
    assert body["needs_teacher_review"] is False
    check = NotebookCheck.objects.get()
    assert MistakeRecord.objects.filter(notebook_check=check, student=world["student"]).count() == 2
    usage = AIUsage.objects.get()
    assert usage.feature == "notebook_check" and usage.is_demo
    # The photo is not kept anywhere.
    assert "image" not in check.result


@pytest.mark.django_db
def test_check_without_student_keeps_no_mistakes(world):
    response = create_check(world["teacher"])
    assert response.status_code == 201
    assert response.data["student"] is None
    assert MistakeRecord.objects.count() == 0


# --- real provider through MockTransport ------------------------------------------------------


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key", AI_MODEL="gemini-test")
def test_provider_reply_with_noise_is_parsed(world, monkeypatch):
    handler = gemini(MODEL_REPLY)
    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    response = create_check(
        world["teacher"],
        student=str(world["student"].id),
        image=photo(WEBP, "p.webp", "image/webp"),
        answer_key="x = 4",
    )
    assert response.status_code == 201, response.data
    body = response.data
    assert body["is_demo"] is False
    assert body["ai_score"] == 2.5  # "2,7" read and snapped to 0.5 steps
    result = body["result"]
    assert [m["type"] for m in result["mistakes"]] == ["sign_error", "other"]
    assert result["strengths"] == ["Tartibli yozgan", "Tenglamani to'g'ri ko'chirgan"]
    assert body["topic"] == "Chiziqli tenglamalar"

    sent = handler.calls[0]
    parts = sent["contents"][0]["parts"]
    assert parts[0]["inline_data"]["mime_type"] == "image/webp"
    assert "x = 4" in parts[-1]["text"] and "2x + 3 = 11" in parts[-1]["text"]
    system = sent["systemInstruction"]["parts"][0]["text"]
    assert "Uzbek" in system and "CONTENT" in system
    # Only the task goes to the model, never the student's name.
    assert "Alisher" not in json.dumps(sent)

    usage = AIUsage.objects.get()
    assert (usage.input_tokens, usage.output_tokens, usage.model_name) == (900, 150, "gemini-test")


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_provider_failure_is_503_and_nothing_saved(world, monkeypatch):
    monkeypatch.setattr(
        providers, "TRANSPORT", httpx.MockTransport(lambda request: httpx.Response(503))
    )
    response = create_check(world["teacher"], student=str(world["student"].id))
    assert response.status_code == 503
    assert response.data["code"] == "ai_unavailable"
    assert response.data["message"]
    assert NotebookCheck.objects.count() == 0
    assert AIUsage.objects.get().success is False


@pytest.mark.django_db
@override_settings(AI_API_KEY="test-key")
def test_garbage_model_reply_is_503(world, monkeypatch):
    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(gemini("I cannot help.")))
    response = create_check(world["teacher"])
    assert response.status_code == 503
    assert response.data["code"] == "ai_bad_response"


# --- files -------------------------------------------------------------------------------------


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("content", "name", "content_type"),
    [
        (b"%PDF-1.4 not an image", "page.jpg", "image/jpeg"),
        (b"", "empty.png", "image/png"),
        (b"GIF89a" + b"\x00" * 20, "a.gif", "image/gif"),
    ],
)
def test_wrong_file_is_400(world, content, name, content_type):
    response = create_check(world["teacher"], image=photo(content, name, content_type))
    assert response.status_code == 400
    assert NotebookCheck.objects.count() == 0 and AIUsage.objects.count() == 0


@pytest.mark.django_db
def test_too_big_file_is_400(world, monkeypatch):
    monkeypatch.setattr("ai.notebook.MAX_IMAGE_BYTES", 32)
    response = create_check(world["teacher"], image=photo(JPEG))
    assert response.status_code == 400


@pytest.mark.django_db
def test_missing_image_is_400(world):
    response = world["teacher"].post(f"{API}/notebook-checks", {"task": "x"}, format="multipart")
    assert response.status_code == 400


# --- permissions -------------------------------------------------------------------------------


@pytest.mark.django_db
def test_teacher_only_checks_own_group_students(world):
    assert create_check(world["teacher"], student=str(world["stranger"].id)).status_code == 404
    other = create_check(world["other_teacher"], student=str(world["student"].id))
    assert other.status_code == 404
    assert create_check(world["owner"], student=str(world["stranger"].id)).status_code == 201


@pytest.mark.django_db
def test_student_checks_only_themself_and_sees_only_own(world):
    own = create_check(world["student_client"])
    assert own.status_code == 201
    assert own.data["student"] == world["student"].id
    other = create_check(world["student_client"], student=str(world["classmate"].id))
    assert other.status_code == 400

    create_check(world["teacher"], student=str(world["classmate"].id))
    listing = world["student_client"].get(f"{API}/notebook-checks").data["results"]
    assert [row["student"] for row in listing] == [world["student"].id]

    classmate_check = NotebookCheck.objects.get(student=world["classmate"])
    detail = world["student_client"].get(f"{API}/notebook-checks/{classmate_check.id}")
    assert detail.status_code == 404
    review = world["student_client"].post(
        f"{API}/notebook-checks/{own.data['id']}/review", {"final_score": 5}, format="json"
    )
    assert review.status_code == 403


@pytest.mark.django_db
def test_teacher_history_hides_other_groups(world):
    create_check(world["owner"], student=str(world["stranger"].id))
    mine = create_check(world["teacher"], student=str(world["student"].id))
    rows = world["teacher"].get(f"{API}/notebook-checks").data["results"]
    assert [row["id"] for row in rows] == [mine.data["id"]]
    owner_rows = world["owner"].get(f"{API}/notebook-checks").data["results"]
    assert len(owner_rows) == 2
    filtered = world["owner"].get(f"{API}/notebook-checks?student={world['stranger'].id}")
    assert len(filtered.data["results"]) == 1


@pytest.mark.django_db
def test_accountant_has_no_access(world):
    assert create_check(world["accountant"]).status_code == 403
    assert world["accountant"].get(f"{API}/notebook-checks").status_code == 403


@pytest.mark.django_db
def test_other_center_gets_404(world, owner, other_tenant):
    check = create_check(world["teacher"], student=str(world["student"].id)).data
    stranger_owner = User.objects.create_user(email="b@example.com", password="StrongPass123")
    Membership.objects.create(tenant=other_tenant, user=stranger_owner, role=Membership.Role.OWNER)
    foreign = client_for(stranger_owner, other_tenant)
    assert foreign.get(f"{API}/notebook-checks/{check['id']}").status_code == 404
    assert foreign.get(f"{API}/notebook-checks").data["results"] == []
    assert create_check(foreign, student=str(world["student"].id)).status_code == 404
    weak = foreign.get(f"{API}/students/{world['student'].id}/weak-topics")
    assert weak.status_code == 404
    # A member of centre A sending centre B's header is not a member there.
    wrong_header = client_for(owner, other_tenant)
    assert wrong_header.get(f"{API}/notebook-checks").status_code == 404


# --- homework and review ---------------------------------------------------------------------


@pytest.mark.django_db
def test_check_from_homework_uses_its_photo_and_review_grades_it(
    world, tenant, django_capture_on_commit_callbacks
):
    submission = submitted_work(tenant, world["group"], world["student"])
    response = world["teacher"].post(
        f"{API}/notebook-checks",
        {"homework_submission": str(submission.id), "language": "uz"},
        format="multipart",
    )
    assert response.status_code == 201, response.data
    body = response.data
    assert body["student"] == world["student"].id
    assert body["max_score"] == 10.0 and body["ai_score"] == 6.0  # whole points for homework
    assert body["homework_title"] == "Tenglamalar"
    assert "2x + 3 = 11" in NotebookCheck.objects.get().task

    url = f"{API}/notebook-checks/{body['id']}/review"
    assert world["teacher"].post(url, {"final_score": "6.5"}, format="json").status_code == 400
    assert world["teacher"].post(url, {"final_score": 11}, format="json").status_code == 400

    with django_capture_on_commit_callbacks(execute=True):
        review = world["teacher"].post(
            url, {"final_score": 7, "teacher_comment": "Ishorani tekshir"}, format="json"
        )
    assert review.status_code == 200, review.data
    assert review.data["final_score"] == 7.0 and review.data["reviewed_by_name"] is not None
    submission.refresh_from_db()
    assert submission.status == HomeworkSubmission.Status.GRADED
    assert submission.score == 7 and submission.feedback == "Ishorani tekshir"
    assert submission.graded_by is not None and submission.graded_at is not None


@pytest.mark.django_db
def test_review_without_homework_and_half_points(world):
    check = create_check(world["teacher"], student=str(world["student"].id)).data
    url = f"{API}/notebook-checks/{check['id']}/review"
    assert world["teacher"].post(url, {"final_score": "3.3"}, format="json").status_code == 400
    response = world["teacher"].post(url, {"final_score": "3.5"}, format="json")
    assert response.status_code == 200
    stored = NotebookCheck.objects.get()
    assert float(stored.final_score) == 3.5 and stored.reviewed_at is not None


@pytest.mark.django_db
def test_homework_of_foreign_group_is_hidden(world, tenant):
    submission = submitted_work(tenant, world["group"], world["student"])
    response = world["other_teacher"].post(
        f"{API}/notebook-checks", {"homework_submission": str(submission.id)}, format="multipart"
    )
    assert response.status_code == 404


@pytest.mark.django_db
def test_homework_without_photo_asks_for_one(world, tenant):
    submission = submitted_work(tenant, world["group"], world["student"], with_photo=False)
    response = world["teacher"].post(
        f"{API}/notebook-checks", {"homework_submission": str(submission.id)}, format="multipart"
    )
    assert response.status_code == 400


@pytest.mark.django_db
def test_student_and_submission_must_match(world, tenant):
    submission = submitted_work(tenant, world["group"], world["student"])
    response = create_check(
        world["teacher"],
        student=str(world["classmate"].id),
        homework_submission=str(submission.id),
    )
    assert response.status_code == 400


# --- weak topics -------------------------------------------------------------------------------


@pytest.mark.django_db
def test_weak_topics_counts_recent_mistakes(world):
    for _ in range(2):
        create_check(world["teacher"], student=str(world["student"].id), language="uz")
    old = create_check(world["teacher"], student=str(world["student"].id), language="en").data
    MistakeRecord.objects.filter(notebook_check_id=old["id"]).update(
        created_at=timezone.now() - timedelta(days=90)
    )
    response = world["teacher"].get(f"{API}/students/{world['student'].id}/weak-topics")
    assert response.status_code == 200
    topics = response.data["topics"]
    assert [(t["topic"], t["count"]) for t in topics] == [("Chiziqli tenglamalar", 4)]
    assert {item["type"] for item in topics[0]["types"]} == {"sign_error", "logic"}

    own = world["student_client"].get(f"{API}/students/{world['student'].id}/weak-topics")
    assert own.status_code == 200
    peek = world["student_client"].get(f"{API}/students/{world['classmate'].id}/weak-topics")
    assert peek.status_code == 404
    foreign = world["teacher"].get(f"{API}/students/{world['stranger'].id}/weak-topics")
    assert foreign.status_code == 404


@pytest.mark.django_db
def test_ai_calls_are_throttled(world, monkeypatch):
    from rest_framework.throttling import SimpleRateThrottle

    rates = {**SimpleRateThrottle.THROTTLE_RATES, "ai": "2/min"}
    monkeypatch.setattr(SimpleRateThrottle, "THROTTLE_RATES", rates)
    codes = [create_check(world["teacher"]).status_code for _ in range(3)]
    assert codes == [201, 201, 429]
    # Reading history is not an AI call.
    assert world["teacher"].get(f"{API}/notebook-checks").status_code == 200


@pytest.mark.django_db
def test_review_can_leave_homework_alone(world, tenant):
    submission = submitted_work(tenant, world["group"], world["student"])
    check = (
        world["teacher"]
        .post(
            f"{API}/notebook-checks",
            {"homework_submission": str(submission.id)},
            format="multipart",
        )
        .data
    )
    response = world["teacher"].post(
        f"{API}/notebook-checks/{check['id']}/review",
        {"final_score": 8, "apply_to_homework": False},
        format="json",
    )
    assert response.status_code == 200
    submission.refresh_from_db()
    assert submission.status == HomeworkSubmission.Status.SUBMITTED and submission.score is None
    assert float(NotebookCheck.objects.get().final_score) == 8


def test_normalize_keeps_verdict_in_line_with_score():
    def verdict(label, score):
        return normalize({"verdict": label, "score": score, "confidence": 0.9}, max_score=5)[
            "verdict"
        ]

    assert verdict("wrong", 2.5) == "partial"
    assert verdict("correct", 4) == "partial"
    assert verdict("wrong", 0) == "wrong"
