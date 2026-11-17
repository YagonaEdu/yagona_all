import json
from datetime import date, timedelta
from pathlib import Path

import pytest
from django.core.management import call_command
from freezegun import freeze_time
from rest_framework.test import APIClient

from academics.models import Course, Enrollment, Group
from mathlab import checking, services
from mathlab.checking import Verdict, check, expected_text, parse_number, validate_answer
from mathlab.models import (
    ExerciseAttempt,
    LessonBlock,
    LessonProgress,
    MathAccess,
    MathCategory,
    MathExercise,
    MathLesson,
    MathTopic,
    QuizAttempt,
)
from students.models import Student
from tenants.models import Membership
from users.models import User

API = "/api/v1/math"
SECRET = "SECRET-EXPLANATION"


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def t(value):
    return {"ru": value, "uz": f"{value} uz", "en": f"{value} en"}


def make_group(tenant, course, name, teacher=None):
    return Group.objects.create(
        tenant=tenant,
        course=course,
        name=name,
        teacher=teacher,
        capacity=10,
        start_date=date.today(),
        end_date=date.today() + timedelta(days=90),
        status=Group.Status.ACTIVE,
    )


# --- fixtures --------------------------------------------------------------------


@pytest.fixture
def library(db):
    category = MathCategory.objects.create(
        slug="algebra", title=t("Алгебра"), is_published=True, order=1
    )
    topic = MathTopic.objects.create(
        category=category, slug="equations", title=t("Уравнения"), is_published=True, order=1
    )
    lesson = MathLesson.objects.create(
        topic=topic, slug="linear", title=t("Линейные"), is_published=True, order=1, pass_score=70
    )
    plain = MathLesson.objects.create(
        topic=topic, slug="plain", title=t("Без теста"), is_published=True, order=2
    )
    hidden = MathLesson.objects.create(
        topic=topic, slug="hidden", title=t("Скрытый"), is_published=False, order=3
    )
    hidden_topic = MathTopic.objects.create(
        category=category, slug="draft-topic", title=t("Черновик"), is_published=False, order=2
    )
    orphan = MathLesson.objects.create(
        topic=hidden_topic, slug="orphan", title=t("Сирота"), is_published=True, order=1
    )
    LessonBlock.objects.create(lesson=lesson, kind="theory", order=1, body=t("$ax+b=0$"))
    LessonBlock.objects.create(
        lesson=lesson, kind="example", order=2, steps=[t("шаг 1"), t("шаг 2")]
    )

    def exercise(lesson, purpose, kind, order, answer, options=()):
        return MathExercise.objects.create(
            lesson=lesson,
            purpose=purpose,
            kind=kind,
            order=order,
            prompt=t(f"Задача {order}"),
            options=list(options),
            answer=answer,
            hint=t("Подсказка"),
            explanation=t(SECRET),
        )

    options = [{"id": "a", "label": t("1")}, {"id": "b", "label": t("2")}]
    practice = [
        exercise(lesson, "practice", "number", 1, {"value": 2.5}),
        exercise(lesson, "practice", "roots", 2, {"values": [2, -3]}),
        exercise(lesson, "practice", "choice", 3, {"option": "b"}, options),
    ]
    quiz = [
        exercise(lesson, "quiz", "number", 1, {"value": 10}),
        exercise(lesson, "quiz", "choice", 2, {"option": "b"}, options),
        exercise(lesson, "quiz", "roots", 3, {"values": []}),
    ]
    plain_ex = exercise(plain, "practice", "number", 1, {"value": 75, "unit": "%"})
    hidden_ex = exercise(hidden, "practice", "number", 1, {"value": 1})
    return {
        "category": category,
        "topic": topic,
        "lesson": lesson,
        "plain": plain,
        "hidden": hidden,
        "orphan": orphan,
        "practice": practice,
        "quiz": quiz,
        "plain_ex": plain_ex,
        "hidden_ex": hidden_ex,
    }


def make_student(tenant, group, phone, name="Алишер"):
    user = User.objects.create_user(phone=phone, password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
    student = Student.objects.create(tenant=tenant, full_name=name, user=user)
    if group is not None:
        Enrollment.objects.create(
            tenant=tenant, student=student, group=group, joined_at=date.today()
        )
    return student, client_for(user, tenant)


@pytest.fixture
def pupil(tenant, academic_setup, library):
    course, group, _ = academic_setup
    student, client = make_student(tenant, group, "998901000001")
    return {"student": student, "client": client, "course": course, "group": group}


@pytest.fixture
def enabled(pupil, tenant):
    MathAccess.objects.create(tenant=tenant)
    return pupil


@pytest.fixture
def admin_user(tenant):
    user = User.objects.create_user(phone="998901000099", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.ADMIN)
    return user


def answers_for(quiz, values):
    return {"answers": {str(item.id): value for item, value in zip(quiz, values, strict=False)}}


# --- checking --------------------------------------------------------------------


@pytest.mark.parametrize(
    "text, expected",
    [
        ("2,5", 2.5),
        ("2.5", 2.5),
        ("-3/4", -0.75),
        ("−3/4", -0.75),
        ("75%", 0.75),
        ("√2/2", 2**0.5 / 2),
        ("2√3", 2 * 3**0.5),
        ("x = 4", 4),
        ("y=-1", -1),
        ("2^3", 8),
        ("3·4", 12),
    ],
)
def test_parse_number_forms(text, expected):
    assert parse_number(text) == pytest.approx(expected)


def test_percent_unit():
    assert parse_number("75%") == pytest.approx(0.75)
    assert parse_number("75%", unit="%") == pytest.approx(75)
    assert parse_number("75", unit="%") == pytest.approx(75)
    answer = {"value": 75, "unit": "%"}
    assert check("number", answer, "75%") == Verdict.CORRECT
    assert check("number", answer, "75") == Verdict.CORRECT
    assert check("number", {"value": 0.75}, "75%") == Verdict.CORRECT


@pytest.mark.parametrize(
    "given",
    [
        "",
        "   ",
        "abc",
        "x",
        "__import__('os')",
        "().__class__",
        "2**1000",
        "9^9^9",
        "(10**7)**10",
        "1/0",
        "√-4",
        "pow(2, 3)",
        "sqrt(x)",
        "1e308*10",
        "2+",
        "a" * 300,
    ],
)
def test_unreadable_numbers_are_invalid(given):
    assert check("number", {"value": 2}, given) == Verdict.INVALID


def test_number_verdicts_and_tolerance():
    assert check("number", {"value": 2.5}, "2,5") == Verdict.CORRECT
    assert check("number", {"value": 2.5}, "5/2") == Verdict.CORRECT
    assert check("number", {"value": 2.5}, "2.6") == Verdict.WRONG
    loose = {"value": 2.5, "tolerance": 0.01}
    assert check("number", loose, "2.509") == Verdict.CORRECT
    assert check("number", loose, "2.491") == Verdict.CORRECT
    assert check("number", loose, "2.52") == Verdict.WRONG
    # Default tolerance is tight: a rounded irrational answer is wrong without one.
    assert check("number", {"value": 2**0.5}, "1.41") == Verdict.WRONG
    assert check("number", {"value": 2**0.5, "tolerance": 0.01}, "1.41") == Verdict.CORRECT
    assert check("number", {"value": 2**0.5}, "√2") == Verdict.CORRECT


@pytest.mark.parametrize(
    "given",
    ["x1 = 2; x2 = -3", "x1=-3; x2=2", "2, -3", "-3, 2", "2 и -3", "2 va -3", "2 and -3", "2;-3"],
)
def test_roots_any_order_and_separator(given):
    assert check("roots", {"values": [2, -3]}, given) == Verdict.CORRECT


def test_roots_verdicts():
    assert check("roots", {"values": [-0.5, 1]}, "-0,5; 1") == Verdict.CORRECT
    assert check("roots", {"values": [-0.5, 1]}, "1; -1/2") == Verdict.CORRECT
    # A repeated root may be written once.
    assert check("roots", {"values": [3, 3]}, "3") == Verdict.CORRECT
    assert check("roots", {"values": [2, -3]}, "2") == Verdict.WRONG
    assert check("roots", {"values": [2, -3]}, "2; -3; 4") == Verdict.WRONG
    assert check("roots", {"values": [2, -3]}, "2; 3") == Verdict.WRONG
    assert check("roots", {"values": [2, -3]}, "2; abc") == Verdict.INVALID
    assert check("roots", {"values": [2**0.5, -(2**0.5)]}, "√2; -√2") == Verdict.CORRECT


@pytest.mark.parametrize(
    "word",
    [
        "нет корней",
        "Нет решений.",
        "корней нет",
        "∅",
        "no solution",
        "No roots",
        "none",
        "yo'q",
        "ildiz yo‘q",
        "yechim yoq",
    ],
)
def test_no_solution_words(word):
    assert check("roots", {"values": []}, word) == Verdict.CORRECT
    assert check("roots", {"values": [1, 2]}, word) == Verdict.WRONG


def test_no_solution_vs_numbers():
    assert check("roots", {"values": []}, "0") == Verdict.WRONG
    assert check("roots", {"values": []}, "") == Verdict.INVALID


def test_choice():
    options = [{"id": "a"}, {"id": "b"}]
    assert check("choice", {"option": "b"}, "b", options) == Verdict.CORRECT
    assert check("choice", {"option": "b"}, "a", options) == Verdict.WRONG
    assert check("choice", {"option": "b"}, "c", options) == Verdict.INVALID
    assert check("choice", {"option": "b"}, "", options) == Verdict.INVALID


def test_unknown_kind_raises():
    with pytest.raises(ValueError):
        check("essay", {}, "1")


def test_expected_text():
    assert expected_text("number", {"value": 2.5}) == "2.5"
    assert expected_text("number", {"value": 4.0}) == "4"
    assert expected_text("number", {"value": 75, "unit": "%"}) == "75%"
    assert expected_text("number", {"value": 2**0.5}) == "1.4142"
    assert expected_text("roots", {"values": [2, -3]}) == "-3; 2"
    assert expected_text("roots", {"values": []}) == "∅"
    assert expected_text("choice", {"option": "b"}) == "b"
    # What the student is shown is itself accepted.
    for kind, answer in [
        ("number", {"value": 2.5}),
        ("number", {"value": 75, "unit": "%"}),
        ("roots", {"values": [2, -3]}),
        ("roots", {"values": []}),
        ("roots", {"values": [-0.5, 1]}),
    ]:
        assert check(kind, answer, expected_text(kind, answer)) == Verdict.CORRECT


def test_validate_answer():
    options = [{"id": "a"}, {"id": "b"}]
    assert validate_answer("choice", {"option": "a"}, options) is None
    assert validate_answer("choice", {"option": "c"}, options)
    assert validate_answer("choice", {"option": "a"}, [{"id": "a"}])
    assert validate_answer("choice", {"option": "a"}, [{"id": "a"}, {"id": "a"}])
    assert validate_answer("number", {"value": "2.5"}, []) is None
    assert validate_answer("number", {}, [])
    assert validate_answer("number", {"value": "abc"}, [])
    assert validate_answer("roots", {"values": [1, 2]}, []) is None
    assert validate_answer("roots", {"values": []}, []) is None
    assert validate_answer("roots", {"values": ["x"]}, [])
    assert validate_answer("essay", {}, [])


# --- access ----------------------------------------------------------------------


@pytest.mark.django_db
def test_no_access_blocks_student(pupil, library):
    client = pupil["client"]
    response = client.get(f"{API}/summary")
    assert response.status_code == 200
    assert response.data == {"enabled": False}
    checks = [
        client.get(f"{API}/categories"),
        client.get(f"{API}/lessons/linear"),
        client.post(f"{API}/lessons/linear/open"),
        client.post(f"{API}/exercises/{library['practice'][0].id}/check", {"answer": "2,5"}),
        client.post(f"{API}/lessons/linear/quiz", answers_for(library["quiz"], []), format="json"),
    ]
    for response in checks:
        assert response.status_code == 403, response.data
        assert response.data["code"] == "math_not_enabled"
    assert not ExerciseAttempt.objects.exists()
    assert not LessonProgress.objects.exists()


@pytest.mark.django_db
@pytest.mark.parametrize("target", ["centre", "course", "group"])
def test_access_targets(pupil, tenant, target):
    kwargs = {
        "centre": {},
        "course": {"course": pupil["course"]},
        "group": {"group": pupil["group"]},
    }
    MathAccess.objects.create(tenant=tenant, **kwargs[target])
    assert services.student_has_access(pupil["student"])
    response = pupil["client"].get(f"{API}/summary")
    assert response.data["enabled"] is True
    assert pupil["client"].get(f"{API}/lessons/linear").status_code == 200


@pytest.mark.django_db
def test_access_elsewhere_does_not_count(pupil, tenant, other_tenant, teacher_membership):
    other_course = Course.objects.create(tenant=tenant, name="Maths")
    other_group = make_group(tenant, other_course, "M1", teacher_membership)
    MathAccess.objects.create(tenant=tenant, course=other_course)
    MathAccess.objects.create(tenant=tenant, group=other_group)
    MathAccess.objects.create(tenant=other_tenant)
    assert not services.student_has_access(pupil["student"])
    assert pupil["client"].get(f"{API}/summary").data == {"enabled": False}


@pytest.mark.django_db
def test_paused_enrollment_loses_group_access(pupil, tenant):
    MathAccess.objects.create(tenant=tenant, group=pupil["group"])
    Enrollment.objects.filter(student=pupil["student"]).update(status=Enrollment.Status.PAUSED)
    assert not services.student_has_access(pupil["student"])


# --- roles -----------------------------------------------------------------------


@pytest.mark.django_db
def test_staff_preview_library_without_progress(owner, teacher_membership, tenant, library):
    for user in (owner, teacher_membership.user):
        client = client_for(user, tenant)
        categories = client.get(f"{API}/categories")
        assert categories.status_code == 200, categories.data
        assert [item["slug"] for item in categories.data] == ["algebra"]
        topics = categories.data[0]["topics"]
        assert [item["slug"] for item in topics] == ["equations"]
        assert topics[0]["lessons_total"] == 2
        topic = client.get(f"{API}/topics/equations")
        assert topic.status_code == 200
        assert [item["slug"] for item in topic.data["lessons"]] == ["linear", "plain"]
        lesson = client.get(f"{API}/lessons/linear?lang=en")
        assert lesson.status_code == 200
        assert lesson.data["title"] == "Линейные en"
        assert lesson.data["progress"]["status"] == "not_started"
        assert lesson.data["next"]["slug"] == "plain" and lesson.data["previous"] is None
        assert len(lesson.data["practice"]) == 3 and len(lesson.data["quiz"]) == 3
    assert not LessonProgress.objects.exists()


@pytest.mark.django_db
def test_staff_cannot_use_student_actions(owner, teacher_membership, tenant, library):
    MathAccess.objects.create(tenant=tenant)
    exercise = library["practice"][0]
    for user in (owner, teacher_membership.user):
        client = client_for(user, tenant)
        responses = [
            client.get(f"{API}/summary"),
            client.post(f"{API}/exercises/{exercise.id}/check", {"answer": "2,5"}),
            client.post(
                f"{API}/lessons/linear/quiz", answers_for(library["quiz"], []), format="json"
            ),
            client.post(f"{API}/lessons/linear/open"),
            client.post(f"{API}/lessons/linear/time", {"seconds": 30}),
            client.post(f"{API}/lessons/plain/complete"),
        ]
        for response in responses:
            assert response.status_code == 403, response.data
    assert not ExerciseAttempt.objects.exists()
    assert not QuizAttempt.objects.exists()
    assert not LessonProgress.objects.exists()


@pytest.mark.django_db
def test_student_cannot_manage_access(pupil):
    client = pupil["client"]
    assert client.get(f"{API}/access").status_code == 403
    assert client.post(f"{API}/access", {}, format="json").status_code == 403
    assert not MathAccess.objects.exists()


@pytest.mark.django_db
def test_teacher_cannot_manage_access(teacher_membership, tenant):
    client = client_for(teacher_membership.user, tenant)
    assert client.get(f"{API}/access").status_code == 403
    assert client.post(f"{API}/access", {}, format="json").status_code == 403


@pytest.mark.django_db
def test_owner_and_admin_manage_access(owner, admin_user, tenant, other_tenant, academic_setup):
    course, group, _ = academic_setup
    owner_client = client_for(owner, tenant)
    admin_client = client_for(admin_user, tenant)

    centre = owner_client.post(f"{API}/access", {}, format="json")
    assert centre.status_code == 201, centre.data
    by_course = admin_client.post(f"{API}/access", {"course": str(course.id)}, format="json")
    assert by_course.status_code == 201, by_course.data
    assert by_course.data["course_name"] == "English"
    by_group = owner_client.post(
        f"{API}/access", {"course": str(course.id), "group": str(group.id)}, format="json"
    )
    assert by_group.status_code == 201, by_group.data
    assert by_group.data["course"] is None and by_group.data["group_name"] == "Beginner A"

    row = MathAccess.objects.get(id=centre.data["id"])
    assert row.tenant == tenant and row.enabled_by == owner

    listed = admin_client.get(f"{API}/access")
    assert listed.status_code == 200
    assert len(listed.data) == 3

    MathAccess.objects.create(tenant=other_tenant)
    assert len(owner_client.get(f"{API}/access").data) == 3
    foreign = MathAccess.objects.get(tenant=other_tenant)
    assert owner_client.delete(f"{API}/access/{foreign.id}").status_code == 404

    assert admin_client.delete(f"{API}/access/{centre.data['id']}").status_code == 204
    assert MathAccess.objects.filter(tenant=tenant).count() == 2


@pytest.mark.django_db
def test_access_validation(owner, tenant, other_tenant, academic_setup):
    course, group, _ = academic_setup
    client = client_for(owner, tenant)
    foreign_course = Course.objects.create(tenant=other_tenant, name="Foreign")
    foreign_group = make_group(other_tenant, foreign_course, "F1")
    other_course = Course.objects.create(tenant=tenant, name="Maths")

    bad = [
        {"course": str(foreign_course.id)},
        {"group": str(foreign_group.id)},
        {"course": str(other_course.id), "group": str(group.id)},
    ]
    for payload in bad:
        response = client.post(f"{API}/access", payload, format="json")
        assert response.status_code == 400, (payload, response.data)
    assert not MathAccess.objects.exists()

    for payload in ({}, {"course": str(course.id)}, {"group": str(group.id)}):
        assert client.post(f"{API}/access", payload, format="json").status_code == 201
        again = client.post(f"{API}/access", payload, format="json")
        assert again.status_code == 400, (payload, again.data)
    # Group given together with its course is the same row as the group alone.
    same = client.post(
        f"{API}/access", {"course": str(course.id), "group": str(group.id)}, format="json"
    )
    assert same.status_code == 400
    assert MathAccess.objects.count() == 3


# --- lesson content --------------------------------------------------------------


def _keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from _keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from _keys(item)


@pytest.mark.django_db
def test_lesson_detail_has_no_answers(enabled, owner, tenant):
    for client in (enabled["client"], client_for(owner, tenant)):
        response = client.get(f"{API}/lessons/linear")
        assert response.status_code == 200
        data = json.loads(json.dumps(response.data, default=str))
        keys = set(_keys(data))
        for forbidden in ("answer", "expected", "explanation", "hint", "values", "option"):
            assert forbidden not in keys
        assert SECRET not in json.dumps(data, ensure_ascii=False)
        assert [block["kind"] for block in data["blocks"]] == ["theory", "example"]
        assert data["blocks"][1]["steps"] == ["шаг 1", "шаг 2"]
        choice = data["practice"][2]
        assert [item["id"] for item in choice["options"]] == ["a", "b"]
    plain = enabled["client"].get(f"{API}/lessons/plain").data
    assert plain["practice"][0]["unit"] == "%"


@pytest.mark.django_db
def test_unpublished_is_hidden(enabled, library, owner, tenant):
    for client in (enabled["client"], client_for(owner, tenant)):
        assert client.get(f"{API}/lessons/hidden").status_code == 404
        assert client.get(f"{API}/lessons/orphan").status_code == 404
        assert client.get(f"{API}/topics/draft-topic").status_code == 404
    client = enabled["client"]
    response = client.post(f"{API}/exercises/{library['hidden_ex'].id}/check", {"answer": "1"})
    assert response.status_code == 404
    assert client.post(f"{API}/lessons/hidden/open").status_code == 404
    assert not ExerciseAttempt.objects.exists()


# --- practice --------------------------------------------------------------------


@pytest.mark.django_db
def test_practice_correct_reveals(enabled, library):
    exercise = library["practice"][0]
    response = enabled["client"].post(f"{API}/exercises/{exercise.id}/check", {"answer": "2,5"})
    assert response.status_code == 200, response.data
    assert response.data["verdict"] == "correct" and response.data["correct"] is True
    assert response.data["expected"] == "2.5"
    assert response.data["explanation"] == SECRET
    attempt = ExerciseAttempt.objects.get()
    assert attempt.is_correct and attempt.given == "2,5"
    assert attempt.tenant == enabled["student"].tenant
    assert LessonProgress.objects.get().status == "in_progress"


@pytest.mark.django_db
def test_practice_wrong_hint_then_reveal(enabled, library):
    exercise = library["practice"][1]
    url = f"{API}/exercises/{exercise.id}/check?lang=uz"
    first = enabled["client"].post(url, {"answer": "2; 3"}).data
    assert first["verdict"] == "wrong"
    assert first["hint"] == "Подсказка uz"
    assert "expected" not in first and "explanation" not in first
    assert first["wrong_tries"] == 1
    second = enabled["client"].post(url, {"answer": "1"}).data
    assert second["wrong_tries"] == 2
    assert second["expected"] == "-3; 2"
    assert second["explanation"] == f"{SECRET} uz"
    assert ExerciseAttempt.objects.filter(is_correct=False).count() == 2


@pytest.mark.django_db
def test_practice_give_up(enabled, library):
    exercise = library["practice"][2]
    url = f"{API}/exercises/{exercise.id}/check"
    response = enabled["client"].post(url, {"give_up": True}, format="json").data
    assert response["verdict"] == "wrong" and response["expected"] == "b"
    assert response["explanation"] == SECRET
    attempt = ExerciseAttempt.objects.get()
    assert attempt.gave_up and not attempt.is_correct
    # Giving up with the right answer typed still counts as wrong.
    response = enabled["client"].post(url, {"answer": "b", "give_up": True}, format="json").data
    assert response["correct"] is False


@pytest.mark.django_db
def test_practice_invalid_not_recorded(enabled, library):
    client = enabled["client"]
    for exercise, given in [
        (library["practice"][0], "abc"),
        (library["practice"][0], ""),
        (library["practice"][1], "2; x"),
        (library["practice"][2], "z"),
    ]:
        response = client.post(f"{API}/exercises/{exercise.id}/check", {"answer": given})
        assert response.status_code == 200
        assert response.data["verdict"] == "invalid"
        assert "expected" not in response.data and "explanation" not in response.data
    assert not ExerciseAttempt.objects.exists()


@pytest.mark.django_db
def test_quiz_exercise_not_checkable_as_practice(enabled, library):
    response = enabled["client"].post(
        f"{API}/exercises/{library['quiz'][0].id}/check", {"answer": "10"}
    )
    assert response.status_code == 404
    assert not ExerciseAttempt.objects.exists()


# --- quiz ------------------------------------------------------------------------


@pytest.mark.django_db
def test_quiz_fail_then_pass(enabled, library):
    client = enabled["client"]
    quiz = library["quiz"]
    url = f"{API}/lessons/linear/quiz"
    failed = client.post(url, answers_for(quiz, ["10", "a", "нет корней"]), format="json")
    assert failed.status_code == 201, failed.data
    assert failed.data["correct_count"] == 2 and failed.data["total"] == 3
    assert failed.data["score_percent"] == 67 and failed.data["passed"] is False
    assert failed.data["pass_score"] == 70
    assert failed.data["progress"]["status"] == "in_progress"
    by_id = {row["exercise"]: row for row in failed.data["answers"]}
    assert by_id[str(quiz[1].id)]["correct"] is False
    assert by_id[str(quiz[1].id)]["expected"] == "b"
    assert by_id[str(quiz[2].id)]["expected"] == "∅"

    passed = client.post(url, answers_for(quiz, ["5*2", "b", "∅"]), format="json")
    assert passed.data["score_percent"] == 100 and passed.data["passed"] is True
    assert passed.data["progress"]["status"] == "completed"
    progress = LessonProgress.objects.get(lesson=library["lesson"])
    assert progress.status == "completed" and progress.completed_at is not None
    assert progress.best_quiz_score == 100

    worse = client.post(url, answers_for(quiz, ["1"]), format="json")
    assert worse.data["score_percent"] == 0
    progress.refresh_from_db()
    assert progress.best_quiz_score == 100 and progress.status == "completed"

    history = client.get(url)
    assert [item["score_percent"] for item in history.data] == [0, 100, 67]
    assert QuizAttempt.objects.count() == 3


@pytest.mark.django_db
def test_quiz_missing_answers_are_wrong(enabled, library):
    quiz = library["quiz"]
    url = f"{API}/lessons/linear/quiz"
    response = enabled["client"].post(url, {"answers": {str(quiz[0].id): "10"}}, format="json")
    assert response.status_code == 201
    assert response.data["correct_count"] == 1 and response.data["total"] == 3
    assert response.data["score_percent"] == 33
    empty = enabled["client"].post(url, {"answers": {}}, format="json")
    assert empty.data["correct_count"] == 0
    assert LessonProgress.objects.get().best_quiz_score == 33


@pytest.mark.django_db
def test_quiz_and_complete_rules(enabled):
    client = enabled["client"]
    no_quiz = client.post(f"{API}/lessons/plain/quiz", {"answers": {}}, format="json")
    assert no_quiz.status_code == 400
    assert client.post(f"{API}/lessons/linear/complete").status_code == 400
    assert LessonProgress.objects.filter(status="completed").count() == 0
    done = client.post(f"{API}/lessons/plain/complete")
    assert done.status_code == 200 and done.data["status"] == "completed"
    again = client.post(f"{API}/lessons/plain/complete")
    assert again.data["completed_at"] == done.data["completed_at"]


# --- time ------------------------------------------------------------------------


@pytest.mark.django_db
def test_time_pings(enabled):
    client = enabled["client"]
    url = f"{API}/lessons/linear/time"
    assert client.post(url, {"seconds": 30}).data["time_spent_sec"] == 30
    assert client.post(url, {"seconds": 3600}).data["time_spent_sec"] == 150
    assert client.post(url, {"seconds": 0}).data["time_spent_sec"] == 150
    assert client.post(url, {"seconds": -5}).status_code == 400
    assert client.post(url, {"seconds": 3601}).status_code == 400
    assert client.post(url, {}).status_code == 400
    assert LessonProgress.objects.get().time_spent_sec == 150


@pytest.mark.django_db
def test_open_lesson_updates_last_opened(enabled):
    client = enabled["client"]
    with freeze_time("2026-03-01 10:00:00"):
        first = client.post(f"{API}/lessons/linear/open")
    with freeze_time("2026-03-02 10:00:00"):
        second = client.post(f"{API}/lessons/linear/open")
    assert first.data["status"] == "in_progress"
    assert second.data["started_at"] == first.data["started_at"]
    assert second.data["last_opened_at"] > first.data["last_opened_at"]
    assert LessonProgress.objects.count() == 1


# --- summary ---------------------------------------------------------------------


@pytest.mark.django_db
def test_summary_counts(enabled, library):
    client = enabled["client"]
    first, second, _ = library["practice"]
    with freeze_time("2026-03-01 08:00:00"):
        client.post(f"{API}/exercises/{first.id}/check", {"answer": "3"})
        client.post(f"{API}/exercises/{first.id}/check", {"answer": "2,5"})
        client.post(f"{API}/exercises/{first.id}/check", {"answer": "5/2"})
        client.post(f"{API}/exercises/{second.id}/check", {"answer": "-3 и 2"})
        client.post(f"{API}/exercises/{second.id}/check", {"answer": "nonsense"})
        client.post(
            f"{API}/lessons/linear/quiz",
            answers_for(library["quiz"], ["10", "b", "нет"]),
            format="json",
        )
        client.post(f"{API}/lessons/linear/time", {"seconds": 90})
    with freeze_time("2026-03-01 09:00:00"):
        client.post(f"{API}/lessons/plain/open")
        client.post(f"{API}/lessons/plain/time", {"seconds": 500})
        data = client.get(f"{API}/summary?lang=en").data

    assert data["enabled"] is True
    assert data["lessons_total"] == 2
    assert data["lessons_completed"] == 1
    assert data["progress_percent"] == 50
    # practice: first exercise solved twice (counted once) + second; quiz: 3 exercises
    assert data["solved_exercises"] == 5
    assert data["correct_answers"] == 6
    assert data["wrong_answers"] == 1
    assert data["attempts"] == 5  # 4 readable practice checks + 1 quiz
    assert data["time_spent_sec"] == 90 + 120
    assert data["streak_days"] == 1
    assert data["next_lesson"]["slug"] == "plain"
    assert data["next_lesson"]["title"] == "Без теста en"
    assert [item["slug"] for item in data["recent"]] == ["plain", "linear"]
    assert data["recent"][1]["progress"]["status"] == "completed"


@pytest.mark.django_db
def test_summary_next_lesson_first_unfinished(enabled, library):
    client = enabled["client"]
    fresh = client.get(f"{API}/summary").data
    assert fresh["next_lesson"]["slug"] == "linear"
    assert fresh["recent"] == [] and fresh["streak_days"] == 0 and fresh["attempts"] == 0
    client.post(f"{API}/lessons/plain/complete")
    data = client.get(f"{API}/summary").data
    assert data["next_lesson"]["slug"] == "linear"
    client.post(
        f"{API}/lessons/linear/quiz", answers_for(library["quiz"], ["10", "b", "∅"]), format="json"
    )
    assert client.get(f"{API}/summary").data["next_lesson"] is None


@pytest.mark.django_db
def test_next_lesson_ignores_unpublished_progress(enabled, library):
    services.open_lesson(student=enabled["student"], lesson=library["hidden"])
    assert enabled["client"].get(f"{API}/summary").data["next_lesson"]["slug"] == "linear"


def _practice_at(client, exercise, moment):
    with freeze_time(moment):
        response = client.post(f"{API}/exercises/{exercise.id}/check", {"answer": "0"})
        assert response.status_code == 200


@pytest.mark.django_db
@pytest.mark.parametrize(
    "moments, now, expected",
    [
        # Asia/Tashkent is UTC+5: 20:00 UTC on the 10th is already the 11th there.
        # today (12th) + yesterday (11th)
        (["2026-03-10 20:00:00", "2026-03-12 04:00:00"], "2026-03-12 10:00:00", 2),
        # yesterday only (would be 0 if days were taken in UTC)
        (["2026-03-10 20:00:00"], "2026-03-12 10:00:00", 1),
        # 10th local and 12th local: broken, only today counts
        (["2026-03-09 20:00:00", "2026-03-12 04:00:00"], "2026-03-12 10:00:00", 1),
        # nothing today or yesterday
        (["2026-03-08 10:00:00", "2026-03-10 10:00:00"], "2026-03-12 10:00:00", 0),
        # 22:00 UTC on the 11th is the 12th 03:00 in Tashkent: 9-10-11 ends yesterday
        (
            ["2026-03-09 10:00:00", "2026-03-10 10:00:00", "2026-03-11 10:00:00"],
            "2026-03-11 22:00:00",
            3,
        ),
    ],
)
def test_streak_in_tenant_timezone(enabled, library, moments, now, expected):
    client = enabled["client"]
    for moment in moments:
        _practice_at(client, library["practice"][0], moment)
    with freeze_time(now):
        assert client.get(f"{API}/summary").data["streak_days"] == expected


@pytest.mark.django_db
def test_streak_counts_quiz_and_completion(enabled, library):
    client = enabled["client"]
    with freeze_time("2026-03-10 06:00:00"):
        client.post(f"{API}/lessons/plain/complete")
    with freeze_time("2026-03-11 06:00:00"):
        client.post(f"{API}/lessons/linear/quiz", {"answers": {}}, format="json")
    _practice_at(client, library["practice"][0], "2026-03-12 06:00:00")
    with freeze_time("2026-03-12 07:00:00"):
        assert client.get(f"{API}/summary").data["streak_days"] == 3


@pytest.mark.django_db
def test_streak_uses_tenant_timezone_setting(enabled, library, tenant):
    tenant.timezone = "UTC"
    tenant.save(update_fields=["timezone"])
    _practice_at(enabled["client"], library["practice"][0], "2026-03-10 20:00:00")
    with freeze_time("2026-03-12 10:00:00"):
        assert enabled["client"].get(f"{API}/summary").data["streak_days"] == 0


@pytest.mark.django_db
def test_progress_counts_in_topic_and_categories(enabled):
    client = enabled["client"]
    client.post(f"{API}/lessons/plain/complete")
    topic = client.get(f"{API}/topics/equations").data
    assert topic["lessons_completed"] == 1 and topic["lessons_total"] == 2
    statuses = {item["slug"]: item["progress"]["status"] for item in topic["lessons"]}
    assert statuses == {"linear": "not_started", "plain": "completed"}
    categories = client.get(f"{API}/categories").data
    assert categories[0]["topics"][0]["lessons_completed"] == 1


# --- group progress --------------------------------------------------------------


@pytest.mark.django_db
def test_group_progress_roles(enabled, owner, teacher_membership, tenant, other_tenant, library):
    group = enabled["group"]
    make_student(tenant, group, "998901000002", name="Бобур")
    enabled["client"].post(
        f"{API}/exercises/{library['practice'][0].id}/check", {"answer": "2,5"}
    )
    enabled["client"].post(f"{API}/lessons/plain/complete")
    owner_client = client_for(owner, tenant)

    url = f"{API}/groups/{group.id}/progress"
    owner_view = owner_client.get(url)
    assert owner_view.status_code == 200, owner_view.data
    rows = {row["full_name"]: row for row in owner_view.data}
    assert set(rows) == {"Алишер", "Бобур"}
    assert rows["Алишер"]["lessons_completed"] == 1
    assert rows["Алишер"]["correct_answers"] == 1
    assert rows["Алишер"]["last_activity_at"] is not None
    assert rows["Бобур"]["lessons_completed"] == 0
    assert rows["Бобур"]["last_activity_at"] is None

    teacher = client_for(teacher_membership.user, tenant)
    assert teacher.get(url).status_code == 200

    other_user = User.objects.create_user(phone="998901000050", password="StrongPass123")
    other_teacher = Membership.objects.create(
        tenant=tenant, user=other_user, role=Membership.Role.TEACHER
    )
    foreign_group = make_group(tenant, enabled["course"], "Other", other_teacher)
    foreign_url = f"{API}/groups/{foreign_group.id}/progress"
    assert teacher.get(foreign_url).status_code == 403
    assert owner_client.get(foreign_url).status_code == 200
    assert enabled["client"].get(url).status_code == 403

    other_course = Course.objects.create(tenant=other_tenant, name="X")
    other_group = make_group(other_tenant, other_course, "X1")
    assert owner_client.get(f"{API}/groups/{other_group.id}/progress").status_code == 404


# --- seed ------------------------------------------------------------------------

SEED_COMMAND = (
    Path(checking.__file__).parent / "management" / "commands" / "seed_math_library.py"
)


def _library_counts():
    return (
        MathCategory.objects.count(),
        MathTopic.objects.count(),
        MathLesson.objects.count(),
        LessonBlock.objects.count(),
        MathExercise.objects.count(),
    )


@pytest.mark.django_db
@pytest.mark.skipif(not SEED_COMMAND.exists(), reason="seed_math_library is not written yet")
def test_seed_math_library():
    from mathlab.content import CATEGORIES

    call_command("seed_math_library")
    counts = _library_counts()
    assert counts[0] == len(CATEGORIES) == 6
    assert counts[1] == sum(len(category["topics"]) for category in CATEGORIES) == 29
    assert counts[2] > 0 and counts[4] > 0
    call_command("seed_math_library")
    assert _library_counts() == counts

    problems = []
    for exercise in MathExercise.objects.select_related("lesson"):
        where = (exercise.lesson.slug, exercise.purpose, exercise.order)
        error = validate_answer(exercise.kind, exercise.answer, exercise.options)
        if error:
            problems.append((*where, error))
            continue
        if exercise.kind in ("number", "roots"):
            shown = expected_text(exercise.kind, exercise.answer)
            verdict = check(exercise.kind, exercise.answer, shown, exercise.options)
            if verdict != Verdict.CORRECT:
                problems.append((*where, shown, verdict))
        if not exercise.prompt.get("ru"):
            problems.append((*where, "no ru prompt"))
    assert problems == []


@pytest.mark.django_db
@pytest.mark.skipif(not SEED_COMMAND.exists(), reason="seed_math_library is not written yet")
def test_seed_enable_tenant(tenant, other_tenant):
    call_command("seed_math_library", "--enable-tenant", tenant.slug)
    call_command("seed_math_library", "--enable-tenant", tenant.slug)
    access = MathAccess.objects.get()
    assert access.tenant == tenant and access.course is None and access.group is None
