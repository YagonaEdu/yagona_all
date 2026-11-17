from datetime import date, timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from academics.models import Enrollment, Group
from homework.models import Homework, HomeworkSubmission
from notifications.models import (
    CenterNotificationRecipient,
    NotificationContact,
    NotificationOutbox,
)
from students.models import Student
from tenants.models import Membership
from users.models import User

PDF = b"%PDF-1.4\n% test\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 16
WEBM = b"\x1a\x45\xdf\xa3" + b"0" * 16


@pytest.fixture(autouse=True)
def media_root(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def upload(name, content, content_type="application/octet-stream"):
    return SimpleUploadedFile(name, content, content_type=content_type)


@pytest.fixture
def setup(tenant, academic_setup, teacher_membership):
    course, group, _ = academic_setup
    user = User.objects.create_user(phone="998901000001", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name="Алишер", user=user)
    classmate = Student.objects.create(tenant=tenant, full_name="Бобур")
    for item in (student, classmate):
        Enrollment.objects.create(tenant=tenant, student=item, group=group, joined_at=date.today())
    return {
        "group": group,
        "course": course,
        "student": student,
        "classmate": classmate,
        "student_client": client_for(user, tenant),
        "teacher_client": client_for(teacher_membership.user, tenant),
    }


def make_homework(tenant, group, **extra):
    data = {
        "tenant": tenant,
        "group": group,
        "title": "Essay",
        "due_at": timezone.now() + timedelta(days=2),
        "max_score": 10,
        "is_published": True,
        "published_at": timezone.now(),
    }
    data.update(extra)
    return Homework.objects.create(**data)


def hand_in(client, homework, text="My answer"):
    draft = client.put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": text}, format="json"
    )
    assert draft.status_code == status.HTTP_200_OK, draft.data
    return client.post(f"/api/v1/homework-submissions/{draft.data['id']}/submit")


# --- permissions -------------------------------------------------------------


@pytest.mark.django_db
def test_teacher_creates_homework_and_students_are_notified(
    setup, tenant, django_capture_on_commit_callbacks
):
    with django_capture_on_commit_callbacks(execute=True):
        response = setup["teacher_client"].post(
            "/api/v1/homeworks",
            {
                "group": str(setup["group"].id),
                "title": "Reading",
                "due_at": (timezone.now() + timedelta(days=1)).isoformat(),
                "max_score": 5,
                "is_published": True,
            },
            format="json",
        )
    assert response.status_code == status.HTTP_201_CREATED, response.data
    assert response.data["course_name"] == "English"
    assert response.data["published_at"]
    # Only the student with an app login gets an in-app notification.
    recipients = CenterNotificationRecipient.objects.filter(notification__tenant=tenant)
    assert list(recipients.values_list("student_id", flat=True)) == [setup["student"].id]


@pytest.mark.django_db
def test_teacher_cannot_use_foreign_group(setup, tenant, teacher_membership):
    other_teacher = Membership.objects.create(
        tenant=tenant,
        user=User.objects.create_user(phone="998900000555", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    foreign = Group.objects.create(
        tenant=tenant,
        course=setup["course"],
        name="Foreign",
        teacher=other_teacher,
        capacity=5,
        start_date=date.today(),
        end_date=date.today(),
    )
    response = setup["teacher_client"].post(
        "/api/v1/homeworks", {"group": str(foreign.id), "title": "X"}, format="json"
    )
    assert response.status_code == status.HTTP_403_FORBIDDEN
    hidden = make_homework(tenant, foreign)
    assert setup["teacher_client"].get(f"/api/v1/homeworks/{hidden.id}").status_code == 404


@pytest.mark.django_db
def test_student_reads_only_published_homework_of_own_groups(setup, tenant):
    visible = make_homework(tenant, setup["group"])
    make_homework(tenant, setup["group"], title="Draft", is_published=False)
    client = setup["student_client"]
    rows = client.get("/api/v1/homeworks").data["results"]
    assert [row["id"] for row in rows] == [str(visible.id)]
    assert rows[0]["my_submission"] is None
    assert rows[0]["total_students"] is None
    assert rows[0]["upload_rules"]["max_files"] == 10
    assert client.post("/api/v1/homeworks", {"title": "x"}, format="json").status_code == 403
    assert client.get(f"/api/v1/homeworks/{visible.id}/submissions").status_code == 403


@pytest.mark.django_db
def test_other_tenant_student_gets_404(setup, tenant, other_tenant):
    homework = make_homework(tenant, setup["group"])
    user = User.objects.create_user(phone="998900000777", password="StrongPass123")
    Membership.objects.create(tenant=other_tenant, user=user, role=Membership.Role.STUDENT)
    Student.objects.create(tenant=other_tenant, full_name="Najaf student", user=user)
    client = client_for(user, other_tenant)
    assert client.get(f"/api/v1/homeworks/{homework.id}").status_code == 404
    put = client.put(f"/api/v1/homeworks/{homework.id}/my-submission", {"text": "x"}, format="json")
    assert put.status_code == 404


@pytest.mark.django_db
def test_student_sees_only_own_submissions(setup, tenant):
    homework = make_homework(tenant, setup["group"])
    HomeworkSubmission.objects.create(
        tenant=tenant, homework=homework, student=setup["classmate"], status="submitted"
    )
    hand_in(setup["student_client"], homework)
    rows = setup["student_client"].get("/api/v1/homework-submissions?mine=1").data["results"]
    assert [row["student"] for row in rows] == [setup["student"].id]


# --- submission rules --------------------------------------------------------


@pytest.mark.django_db
def test_submit_on_time_then_late(setup, tenant):
    on_time = make_homework(tenant, setup["group"])
    response = hand_in(setup["student_client"], on_time)
    assert response.data["status"] == "submitted"
    assert response.data["attempt"] == 1

    late = make_homework(tenant, setup["group"], due_at=timezone.now() - timedelta(hours=1))
    assert hand_in(setup["student_client"], late).data["status"] == "late"


@pytest.mark.django_db
def test_late_blocked_when_not_allowed(setup, tenant):
    homework = make_homework(
        tenant, setup["group"], due_at=timezone.now() - timedelta(hours=1), allow_late=False
    )
    response = setup["student_client"].put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": "x"}, format="json"
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "Срок сдачи истёк" in str(response.data)


@pytest.mark.django_db
def test_resubmit_rules(setup, tenant):
    client = setup["student_client"]
    once = make_homework(tenant, setup["group"], allow_resubmit=False)
    hand_in(client, once)
    again = client.put(f"/api/v1/homeworks/{once.id}/my-submission", {"text": "v2"}, format="json")
    assert again.status_code == status.HTTP_400_BAD_REQUEST

    twice = make_homework(tenant, setup["group"], allow_resubmit=True)
    hand_in(client, twice)
    response = hand_in(client, twice, text="v2")
    assert response.data["status"] == "submitted"
    assert response.data["attempt"] == 2
    assert response.data["text"] == "v2"


@pytest.mark.django_db
def test_empty_submission_rejected(setup, tenant):
    homework = make_homework(tenant, setup["group"])
    draft = setup["student_client"].put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": "  "}, format="json"
    )
    response = setup["student_client"].post(
        f"/api/v1/homework-submissions/{draft.data['id']}/submit"
    )
    assert response.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_grade_and_return_flow(setup, tenant):
    homework = make_homework(tenant, setup["group"], allow_late=False)
    submission_id = hand_in(setup["student_client"], homework).data["id"]
    teacher = setup["teacher_client"]

    too_high = teacher.post(
        f"/api/v1/homework-submissions/{submission_id}/grade", {"score": 11}, format="json"
    )
    assert too_high.status_code == status.HTTP_400_BAD_REQUEST
    student_grade = setup["student_client"].post(
        f"/api/v1/homework-submissions/{submission_id}/grade", {"score": 10}, format="json"
    )
    assert student_grade.status_code == status.HTTP_403_FORBIDDEN

    returned = teacher.post(
        f"/api/v1/homework-submissions/{submission_id}/return",
        {"feedback": "Добавь вывод"},
        format="json",
    )
    assert returned.data["status"] == "returned"

    # Returned work can be redone even after the deadline with allow_late=False.
    Homework.objects.filter(id=homework.id).update(due_at=timezone.now() - timedelta(hours=1))
    redo = hand_in(setup["student_client"], homework, text="С выводом")
    assert redo.data["status"] == "late"
    assert redo.data["attempt"] == 2

    graded = teacher.post(
        f"/api/v1/homework-submissions/{submission_id}/grade",
        {"score": 9, "feedback": "Отлично"},
        format="json",
    )
    assert graded.data["status"] == "graded"
    assert graded.data["score"] == 9
    blocked = setup["student_client"].put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": "x"}, format="json"
    )
    assert blocked.status_code == status.HTTP_400_BAD_REQUEST


@pytest.mark.django_db
def test_ungraded_homework_rejects_score(setup, tenant):
    homework = make_homework(tenant, setup["group"], max_score=None)
    submission_id = hand_in(setup["student_client"], homework).data["id"]
    url = f"/api/v1/homework-submissions/{submission_id}/grade"
    assert setup["teacher_client"].post(url, {"score": 3}, format="json").status_code == 400
    assert setup["teacher_client"].post(url, {"feedback": "ok"}, format="json").status_code == 200


@pytest.mark.django_db
def test_teacher_submission_table_hides_drafts(setup, tenant):
    homework = make_homework(tenant, setup["group"])
    setup["student_client"].put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": "secret draft"}, format="json"
    )
    rows = setup["teacher_client"].get(f"/api/v1/homeworks/{homework.id}/submissions").data
    assert {row["status"] for row in rows} == {"missing"}
    assert "secret draft" not in str(rows)
    assert len(rows) == 2
    listed = setup["teacher_client"].get("/api/v1/homeworks").data["results"][0]
    assert listed["total_students"] == 2
    assert listed["submitted_count"] == 0


# --- files -------------------------------------------------------------------


def _draft(setup, homework):
    response = setup["student_client"].put(
        f"/api/v1/homeworks/{homework.id}/my-submission", {"text": ""}, format="json"
    )
    return response.data["id"]


@pytest.mark.django_db
def test_upload_validates_type_signature_and_size(setup, tenant, monkeypatch):
    homework = make_homework(tenant, setup["group"])
    submission_id = _draft(setup, homework)
    url = f"/api/v1/homework-submissions/{submission_id}/files"
    client = setup["student_client"]

    ok = client.post(url, {"file": upload("voice.webm", WEBM, "audio/webm")}, format="multipart")
    assert ok.status_code == status.HTTP_201_CREATED, ok.data
    assert ok.data["original_name"] == "voice.webm"

    exe = client.post(url, {"file": upload("virus.exe", b"MZ")}, format="multipart")
    assert exe.status_code == 400
    assert "тип не поддерживается" in str(exe.data)

    fake = client.post(url, {"file": upload("page.pdf", b"<html>")}, format="multipart")
    assert fake.status_code == 400

    monkeypatch.setattr("homework.validators.MAX_SUBMISSION_FILE_SIZE", 10)
    big = client.post(url, {"file": upload("scan.png", PNG)}, format="multipart")
    assert big.status_code == 400
    assert "больше" in str(big.data)


@pytest.mark.django_db
def test_upload_limit_and_delete(setup, tenant, monkeypatch):
    monkeypatch.setattr("homework.services.MAX_SUBMISSION_FILES", 2)
    homework = make_homework(tenant, setup["group"])
    submission_id = _draft(setup, homework)
    url = f"/api/v1/homework-submissions/{submission_id}/files"
    client = setup["student_client"]
    first = client.post(url, {"file": upload("a.pdf", PDF)}, format="multipart")
    client.post(url, {"file": upload("b.pdf", PDF)}, format="multipart")
    third = client.post(url, {"file": upload("c.pdf", PDF)}, format="multipart")
    assert third.status_code == 400
    removed = client.delete(f"{url}/{first.data['id']}")
    assert removed.status_code == status.HTTP_204_NO_CONTENT
    submitted = client.post(f"/api/v1/homework-submissions/{submission_id}/submit")
    assert submitted.data["status"] == "submitted"
    assert len(submitted.data["files"]) == 1


@pytest.mark.django_db
def test_signed_file_url(setup, tenant):
    homework = make_homework(tenant, setup["group"])
    submission_id = _draft(setup, homework)
    created = setup["student_client"].post(
        f"/api/v1/homework-submissions/{submission_id}/files",
        {"file": upload("work.pdf", PDF)},
        format="multipart",
    )
    url = created.data["download_url"]
    anonymous = APIClient()
    response = anonymous.get(url)
    assert response.status_code == 200
    assert b"".join(response.streaming_content) == PDF
    partial = anonymous.get(url, HTTP_RANGE="bytes=0-3")
    assert partial.status_code == 206
    assert b"".join(partial.streaming_content) == PDF[:4]
    tampered = url[:-3] + ("aaa" if not url.endswith("aaa") else "bbb")
    assert anonymous.get(tampered).status_code == 404


# --- notifications & reminders ----------------------------------------------


@pytest.mark.django_db
def test_grading_queues_telegram_message(
    setup, tenant, settings, django_capture_on_commit_callbacks
):
    settings.TELEGRAM_BOT_TOKEN = ""
    NotificationContact.objects.create(
        tenant=tenant, student=setup["student"], address="100200", is_verified=True
    )
    homework = make_homework(tenant, setup["group"])
    submission_id = hand_in(setup["student_client"], homework).data["id"]
    with django_capture_on_commit_callbacks(execute=True):
        setup["teacher_client"].post(
            f"/api/v1/homework-submissions/{submission_id}/grade", {"score": 8}, format="json"
        )
    message = NotificationOutbox.objects.get(template__key="homework_graded")
    assert "8 из 10" in message.rendered_body


@pytest.mark.django_db
def test_due_reminders_are_sent_once(setup, tenant):
    from homework.services import send_due_reminders

    soon = make_homework(tenant, setup["group"], due_at=timezone.now() + timedelta(hours=5))
    make_homework(tenant, setup["group"], due_at=timezone.now() + timedelta(days=3))
    assert send_due_reminders() == 1
    assert send_due_reminders() == 0
    soon.refresh_from_db()
    assert soon.reminded_at is not None


@pytest.mark.django_db
def test_teacher_reminds_only_students_without_work(setup, tenant):
    homework = make_homework(tenant, setup["group"])
    url = f"/api/v1/homeworks/{homework.id}/remind"
    response = setup["teacher_client"].post(url)
    assert response.status_code == 200
    assert response.data == {"sent": 2}
    hand_in(setup["student_client"], homework)
    assert setup["teacher_client"].post(url).data == {"sent": 1}
    assert setup["student_client"].post(url).status_code == 403
    draft = make_homework(tenant, setup["group"], is_published=False)
    assert setup["teacher_client"].post(f"/api/v1/homeworks/{draft.id}/remind").status_code == 400


@pytest.mark.django_db
def test_homework_list_is_ordered_for_pagination(setup, tenant):
    import warnings

    from django.core.paginator import UnorderedObjectListWarning

    make_homework(tenant, setup["group"])
    with warnings.catch_warnings():
        warnings.simplefilter("error", UnorderedObjectListWarning)
        assert setup["teacher_client"].get("/api/v1/homeworks").status_code == 200
        assert setup["student_client"].get("/api/v1/homeworks").status_code == 200
