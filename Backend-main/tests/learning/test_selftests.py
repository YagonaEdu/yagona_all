from types import SimpleNamespace

import pytest
from rest_framework.test import APIClient

from tenants.models import Membership
from users.models import User

MATERIAL_TEXT = (
    "Photosynthesis happens in the chloroplasts of green plants. "
    "Plants absorb sunlight and transform it into chemical energy. "
    "Carbon dioxide enters the leaves through tiny openings called stomata. "
    "Oxygen is released into the atmosphere as a byproduct of the process. "
    "Glucose produced by photosynthesis feeds the whole plant every day. "
    "Without chlorophyll the leaves cannot capture the energy of sunlight."
)
WORDS = [
    ("apple", "olma"),
    ("bridge", "koʻprik"),
    ("castle", "qasr"),
    ("dragon", "ajdar"),
    ("forest", "oʻrmon"),
    ("garden", "bogʻ|bogʻcha"),
]


def _client(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def setup(tenant, academic_setup, teacher_membership):
    from academics.models import Enrollment, Group
    from assignments.models import TeachingMaterial
    from students.models import Student
    from vocab.models import VocabList, VocabWord

    course, group, room = academic_setup
    other_group = Group.objects.create(
        tenant=tenant, course=course, name="Other", teacher=None, capacity=5, status="active"
    )

    def student(phone, name, in_group):
        user = User.objects.create_user(phone=phone, password="StrongPass123")
        Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.STUDENT)
        st = Student.objects.create(
            tenant=tenant, full_name=name, phone=phone, status=Student.Status.ACTIVE, user=user
        )
        Enrollment.objects.create(
            tenant=tenant, student=st, group=in_group, status="active", joined_at=group.start_date
        )
        return user, st

    me_user, me = student("998901110001", "Me", group)
    other_user, other = student("998901110002", "Other", other_group)

    vocab = VocabList.objects.create(
        tenant=tenant, group=group, title="Fairy words", is_published=True
    )
    for order, (term, translation) in enumerate(WORDS):
        VocabWord.objects.create(
            tenant=tenant, list=vocab, term=term, translation=translation, order=order
        )
    hidden_vocab = VocabList.objects.create(
        tenant=tenant, group=other_group, title="Hidden", is_published=True
    )
    VocabWord.objects.create(tenant=tenant, list=hidden_vocab, term="x", translation="y")

    material = TeachingMaterial.objects.create(
        tenant=tenant,
        teacher=teacher_membership,
        group=group,
        title="Photosynthesis",
        material_type="text",
        text_content=MATERIAL_TEXT,
        status="published",
    )
    hidden_material = TeachingMaterial.objects.create(
        tenant=tenant,
        teacher=teacher_membership,
        group=other_group,
        title="Hidden lesson",
        material_type="text",
        text_content=MATERIAL_TEXT,
        status="published",
    )
    draft = TeachingMaterial.objects.create(
        tenant=tenant,
        teacher=teacher_membership,
        group=group,
        title="Draft",
        material_type="text",
        text_content=MATERIAL_TEXT,
        status="draft",
    )
    return SimpleNamespace(
        me_user=me_user,
        me=me,
        other_user=other_user,
        other=other,
        vocab=vocab,
        hidden_vocab=hidden_vocab,
        material=material,
        hidden_material=hidden_material,
        draft=draft,
        teacher=teacher_membership,
        group=group,
    )


def _create(client, **body):
    return client.post("/api/v1/self-tests", body, format="json")


@pytest.mark.django_db
def test_sources_show_only_what_the_student_may_read(tenant, setup):
    data = _client(setup.me_user, tenant).get("/api/v1/self-tests/sources").json()
    assert [item["title"] for item in data["vocab_lists"]] == ["Fairy words"]
    assert [item["title"] for item in data["materials"]] == ["Photosynthesis"]
    assert data["counts"] == [5, 10, 20]


@pytest.mark.django_db
def test_vocab_words_test_hides_answers_until_answered(tenant, setup):
    client = _client(setup.me_user, tenant)
    response = _create(client, source="vocab", source_id=str(setup.vocab.id), kind="words", count=5)
    assert response.status_code == 201, response.json()
    test = response.json()
    assert test["total"] == 5 and test["status"] == "in_progress"
    assert {q["question_type"] for q in test["questions"]} <= {"choice", "typing"}
    assert all(q["expected"] is None and q["explanation"] is None for q in test["questions"])
    for q in test["questions"]:
        if q["question_type"] == "choice":
            assert len(q["options"]) == 4 and len(set(q["options"])) == 4


@pytest.mark.django_db
def test_answers_are_checked_once_and_explained(tenant, setup):
    from selftests.models import SelfTestQuestion

    client = _client(setup.me_user, tenant)
    test = _create(
        client, source="vocab", source_id=str(setup.vocab.id), kind="words", count=5
    ).json()
    for q in test["questions"]:
        stored = SelfTestQuestion.objects.get(id=q["id"])
        right = (
            stored.expected if q["question_type"] == "choice" else stored.expected.split("|")[-1]
        )
        answered = client.put(
            f"/api/v1/self-tests/{test['id']}/answers/{q['id']}",
            {"given_answer": right},
            format="json",
        ).json()
        assert answered["is_correct"] is True, (q, answered)
        assert answered["expected"] and answered["explanation"]
        again = client.put(
            f"/api/v1/self-tests/{test['id']}/answers/{q['id']}",
            {"given_answer": "wrong"},
            format="json",
        ).json()
        assert again["is_correct"] is True and again["given_answer"] == right
    finished = client.post(f"/api/v1/self-tests/{test['id']}/finish").json()
    assert finished["score_percent"] == 100 and finished["correct_count"] == 5
    late = client.put(
        f"/api/v1/self-tests/{test['id']}/answers/{test['questions'][0]['id']}",
        {"given_answer": "x"},
        format="json",
    )
    assert late.status_code == 400


@pytest.mark.django_db
def test_sentence_questions_are_checked(tenant, setup):
    client = _client(setup.me_user, tenant)
    test = _create(
        client, source="vocab", source_id=str(setup.vocab.id), kind="sentences", count=5
    ).json()
    assert {q["question_type"] for q in test["questions"]} == {"sentence"}
    first = test["questions"][0]
    good = client.put(
        f"/api/v1/self-tests/{test['id']}/answers/{first['id']}",
        {"given_answer": f"I like this {first['prompt']} very much"},
        format="json",
    ).json()
    assert good["is_correct"] is True and good["feedback"]
    second = test["questions"][1]
    bad = client.put(
        f"/api/v1/self-tests/{test['id']}/answers/{second['id']}",
        {"given_answer": "nothing here"},
        format="json",
    ).json()
    assert bad["is_correct"] is False


@pytest.mark.django_db
def test_material_test_without_ai_uses_the_material_sentences(tenant, setup):
    from selftests.models import SelfTestQuestion

    client = _client(setup.me_user, tenant)
    response = _create(
        client, source="material", source_id=str(setup.material.id), kind="mix", count=5
    )
    assert response.status_code == 201, response.json()
    test = response.json()
    assert test["is_demo"] is True and test["total"] == 5
    for q in test["questions"]:
        assert "_____" in q["prompt"]
        stored = SelfTestQuestion.objects.get(id=q["id"])
        assert stored.expected.lower() in MATERIAL_TEXT.lower()
    short = next((q for q in test["questions"] if q["question_type"] == "short"), None)
    if short:
        stored = SelfTestQuestion.objects.get(id=short["id"])
        answered = client.put(
            f"/api/v1/self-tests/{test['id']}/answers/{short['id']}",
            {"given_answer": stored.expected.upper()},
            format="json",
        ).json()
        assert answered["is_correct"] is True


@pytest.mark.django_db
def test_material_test_with_ai_keeps_only_valid_questions(tenant, setup, monkeypatch):
    from selftests import services

    calls = []

    def fake_run(request, feature, prompt, system, images=(), *, demo=None, **options):
        calls.append(feature)
        if feature == "selftest_material":
            assert "Photosynthesis" in prompt and "chloroplasts" in prompt
            return SimpleNamespace(
                demo=False,
                data={
                    "questions": [
                        {
                            "type": "choice",
                            "question": "Where does photosynthesis happen?",
                            "options": ["chloroplasts", "roots", "stomata", "seeds"],
                            "answer_index": 0,
                            "explanation": "In the chloroplasts.",
                        },
                        {"type": "choice", "question": "Broken", "options": ["a", "a"]},
                        {
                            "type": "short",
                            "question": "Which gas is released?",
                            "answer": "oxygen",
                            "explanation": "Oxygen is a byproduct.",
                        },
                        {"type": "essay", "question": "Not allowed"},
                    ]
                },
            )
        return SimpleNamespace(demo=False, data={"correct": True, "feedback": "Well done."})

    monkeypatch.setattr(services.ai_service, "run", fake_run)
    client = _client(setup.me_user, tenant)
    test = _create(
        client, source="material", source_id=str(setup.material.id), kind="mix", count=5
    ).json()
    assert test["is_demo"] is False
    assert [q["question_type"] for q in test["questions"]] == ["choice", "short"]
    short = test["questions"][1]
    answered = client.put(
        f"/api/v1/self-tests/{test['id']}/answers/{short['id']}",
        {"given_answer": "O2 gas"},
        format="json",
    ).json()
    assert answered["is_correct"] is True and answered["feedback"] == "Well done."
    assert answered["expected"] == "oxygen"
    assert calls == ["selftest_material", "selftest_short"]


@pytest.mark.django_db
@pytest.mark.parametrize(
    "body",
    [
        {"source": "vocab", "kind": "words", "count": 7},
        {"source": "vocab", "kind": "choice", "count": 5},
        {"source": "material", "kind": "words", "count": 5},
    ],
)
def test_bad_choices_are_rejected(tenant, setup, body):
    source_id = setup.vocab.id if body["source"] == "vocab" else setup.material.id
    response = _create(_client(setup.me_user, tenant), source_id=str(source_id), **body)
    assert response.status_code == 400


@pytest.mark.django_db
def test_hidden_or_draft_sources_cannot_be_used(tenant, setup):
    client = _client(setup.me_user, tenant)
    for source, item in (
        ("vocab", setup.hidden_vocab),
        ("material", setup.hidden_material),
        ("material", setup.draft),
    ):
        kind = "words" if source == "vocab" else "choice"
        response = _create(client, source=source, source_id=str(item.id), kind=kind, count=5)
        assert response.status_code == 400, (source, item.title)


@pytest.mark.django_db
def test_who_sees_the_results(tenant, setup):
    me = _client(setup.me_user, tenant)
    test = _create(me, source="vocab", source_id=str(setup.vocab.id), kind="words", count=5).json()

    other = _client(setup.other_user, tenant)
    assert other.get("/api/v1/self-tests").json()["results"] == []
    assert other.get(f"/api/v1/self-tests/{test['id']}").status_code == 404

    teacher = _client(setup.teacher.user, tenant)
    rows = teacher.get("/api/v1/self-tests").json()["results"]
    assert [row["student_name"] for row in rows] == ["Me"]
    assert teacher.get(f"/api/v1/self-tests/{test['id']}").status_code == 200
    # The student card asks for one student's tests.
    mine = teacher.get(f"/api/v1/self-tests?student={setup.me.id}").json()["results"]
    assert [row["id"] for row in mine] == [test["id"]]
    assert teacher.get(f"/api/v1/self-tests?student={setup.other.id}").json()["results"] == []
    created = _create(teacher, source="vocab", source_id=str(setup.vocab.id), kind="words", count=5)
    assert created.status_code == 403

    stranger = User.objects.create_user(phone="998909990000", password="StrongPass123")
    Membership.objects.create(tenant=tenant, user=stranger, role=Membership.Role.TEACHER)
    assert _client(stranger, tenant).get("/api/v1/self-tests").json()["results"] == []
