import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from homework.models import Homework, HomeworkSubmission
from students.models import Student
from vocab.models import VocabExam, VocabWord


@pytest.mark.django_db
def test_seed_demo_learning_data_is_idempotent(settings):
    settings.TELEGRAM_BOT_TOKEN = ""
    call_command("seed_demo", verbosity=0)
    call_command("seed_demo", verbosity=0)

    student = Student.objects.get(phone="+998901000001")
    homeworks = Homework.objects.filter(tenant=student.tenant)
    assert homeworks.count() == 3
    graded = HomeworkSubmission.objects.get(student=student)
    assert graded.status == "graded" and graded.score == 9
    assert VocabWord.objects.filter(list__title="Math in English").count() == 30
    assert VocabExam.objects.filter(title="Math in English · экзамен 1").count() == 1

    client = APIClient()
    client.force_authenticate(student.user)
    client.credentials(HTTP_X_TENANT_ID=str(student.tenant_id))
    rows = client.get("/api/v1/homeworks").data["results"]
    states = sorted(
        (row["is_overdue"], (row["my_submission"] or {}).get("status", "")) for row in rows
    )
    assert states == [(False, ""), (True, ""), (True, "graded")]
    exams = client.get("/api/v1/vocab-exams").data["results"]
    assert exams[0]["state"] == "open" and exams[0]["can_start"] is True
    started = client.post(f"/api/v1/vocab-exams/{exams[0]['id']}/start")
    assert started.status_code == 201
    assert len(started.data["questions"]) == 20
    assert client.get("/api/v1/vocab-practice").data["due_count"] == 30
