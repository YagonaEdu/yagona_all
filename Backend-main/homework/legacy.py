"""Copy legacy ``assignments`` homework into ``homework``.

Idempotent: copied rows keep the source UUIDs, so re-running only adds
what appeared since the last run. Works with both real and historical
(migration) models, which is why models are passed in.
"""

import os

LEGACY_STATUS = {"submitted": "submitted", "late": "late", "graded": "graded"}


def _size(field_file):
    try:
        return field_file.size
    except (OSError, ValueError):
        return 0


def copy_legacy_assignments(
    *,
    Assignment,
    AssignmentSubmission,
    Homework,
    HomeworkAttachment,
    HomeworkSubmission,
    SubmissionFile,
):
    copied = {"homeworks": 0, "submissions": 0}
    existing = set(Homework.objects.values_list("id", flat=True))
    for source in Assignment.objects.select_related("teacher").iterator():
        if source.id in existing:
            continue
        description = source.description or ""
        if source.instructions:
            description = f"{description}\n\n{source.instructions}".strip()
        homework = Homework.objects.create(
            id=source.id,
            tenant_id=source.tenant_id,
            group_id=source.group_id,
            title=source.title,
            description=description,
            due_at=source.due_at,
            max_score=source.max_score,
            allow_late=True,
            allow_resubmit=False,
            is_published=source.status in {"published", "closed"},
            # Already announced by the old module: don't notify again.
            published_at=source.created_at if source.status != "draft" else None,
            created_by_id=source.teacher.user_id,
        )
        if source.link:
            HomeworkAttachment.objects.create(
                tenant_id=source.tenant_id, homework=homework, title="Ссылка", url=source.link
            )
        if source.attachment:
            name = os.path.basename(source.attachment.name)
            HomeworkAttachment.objects.create(
                tenant_id=source.tenant_id,
                homework=homework,
                title=name[:200],
                file=source.attachment.name,
                original_name=name[:255],
                size=_size(source.attachment),
            )
        copied["homeworks"] += 1

    existing = set(HomeworkSubmission.objects.values_list("id", flat=True))
    rows = AssignmentSubmission.objects.filter(status__in=LEGACY_STATUS.keys())
    for source in rows.iterator():
        if source.id in existing:
            continue
        submission = HomeworkSubmission.objects.create(
            id=source.id,
            tenant_id=source.tenant_id,
            homework_id=source.assignment_id,
            student_id=source.student_id,
            status=LEGACY_STATUS[source.status],
            text=source.text_answer or "",
            submitted_at=source.submitted_at or source.updated_at,
            score=source.score,
            feedback=source.teacher_feedback or "",
            graded_by_id=source.graded_by_id,
            graded_at=source.graded_at,
            attempt=1,
        )
        if source.attachment:
            name = os.path.basename(source.attachment.name)
            SubmissionFile.objects.create(
                tenant_id=source.tenant_id,
                submission=submission,
                file=source.attachment.name,
                original_name=name[:255],
                size=_size(source.attachment),
            )
        copied["submissions"] += 1
    return copied
