"""The legacy `assignments` homework and vocabulary must survive the move to homework/vocab.

Runs the real migrations: roll back to the last schema that still has the legacy tables,
create rows with historical models, then migrate forward through the copy and the drop.
"""

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

BEFORE = [
    (
        "assignments",
        "0005_rename_assignments_tenant__qz_status_assignments_tenant__f78700_idx_and_more",
    ),
    ("homework", "0001_initial"),
    ("vocab", "0001_initial"),
    # The historical User must have the current columns (avatar is NOT NULL since 0002).
    ("users", "0002_user_photo_avatar"),
]
AFTER = [
    ("assignments", "0006_drop_legacy_homework_and_quizzes"),
    ("homework", "0002_copy_legacy_assignments"),
    ("vocab", "0002_copy_legacy_vocabulary"),
    ("users", "0002_user_photo_avatar"),
]


@pytest.mark.django_db(transaction=True)
def test_legacy_rows_are_copied_before_tables_are_dropped():
    executor = MigrationExecutor(connection)
    executor.migrate(BEFORE)
    old = executor.loader.project_state(BEFORE).apps

    tenant = old.get_model("tenants", "Tenant").objects.create(name="Legacy", slug="legacy")
    user = old.get_model("users", "User").objects.create(email="t@legacy.example.com", password="x")
    teacher = old.get_model("tenants", "Membership").objects.create(
        tenant=tenant, user=user, role="teacher"
    )
    course = old.get_model("academics", "Course").objects.create(tenant=tenant, name="English")
    group = old.get_model("academics", "Group").objects.create(
        tenant=tenant, course=course, name="B1", teacher=teacher
    )
    student = old.get_model("students", "Student").objects.create(tenant=tenant, full_name="Ali")
    assignment = old.get_model("assignments", "Assignment").objects.create(
        tenant=tenant,
        teacher=teacher,
        group=group,
        title="Essay",
        description="Write",
        instructions="150 words",
        link="https://example.com/task",
        max_score=10,
        status="published",
    )
    submissions = old.get_model("assignments", "AssignmentSubmission")
    graded = submissions.objects.create(
        tenant=tenant,
        assignment=assignment,
        student=student,
        status="graded",
        text_answer="Done",
        score=9,
        teacher_feedback="Good",
    )
    vocab_set = old.get_model("assignments", "VocabularySet").objects.create(
        tenant=tenant, teacher=teacher, group=group, title="Unit 1", topic="A1", status="published"
    )
    old.get_model("assignments", "VocabularyEntry").objects.create(
        tenant=tenant,
        vocabulary_set=vocab_set,
        word="apple",
        translation="яблоко",
        pronunciation="ˈæpl",
        position=1,
    )

    executor = MigrationExecutor(connection)
    executor.migrate(AFTER)
    new = executor.loader.project_state(AFTER).apps

    homework = new.get_model("homework", "Homework").objects.get(id=assignment.id)
    assert homework.is_published and homework.max_score == 10
    assert homework.description == "Write\n\n150 words"
    assert homework.created_by_id == user.id
    attachments = new.get_model("homework", "HomeworkAttachment").objects.filter(homework=homework)
    assert list(attachments.values_list("url", flat=True)) == ["https://example.com/task"]
    copied = new.get_model("homework", "HomeworkSubmission").objects.get(id=graded.id)
    assert (copied.status, copied.score, copied.feedback, copied.text) == (
        "graded",
        9,
        "Good",
        "Done",
    )

    vocab_list = new.get_model("vocab", "VocabList").objects.get(id=vocab_set.id)
    assert vocab_list.is_published and vocab_list.level == "A1"
    word = new.get_model("vocab", "VocabWord").objects.get(list=vocab_list)
    assert (word.term, word.translation, word.transcription) == ("apple", "яблоко", "ˈæpl")

    # Legacy tables are gone after the drop migration.
    tables = connection.introspection.table_names()
    assert "assignments_assignment" not in tables
    assert "assignments_quiz" not in tables
    assert "assignments_teachingmaterial" in tables
