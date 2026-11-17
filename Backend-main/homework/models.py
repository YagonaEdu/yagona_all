import os
import uuid

from django.conf import settings
from django.db import models

from core.models import TenantModel


def homework_upload_path(instance, filename):
    # Random folder per upload: original names may repeat and must not be guessable.
    return f"homework/{instance.tenant_id}/{uuid.uuid4().hex}/{os.path.basename(filename)}"


class Homework(TenantModel):
    group = models.ForeignKey("academics.Group", on_delete=models.PROTECT, related_name="homeworks")
    lesson = models.ForeignKey(
        "scheduling.Lesson",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="homeworks",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    due_at = models.DateTimeField(null=True, blank=True)
    max_score = models.PositiveIntegerField(null=True, blank=True)
    allow_late = models.BooleanField(default=True)
    allow_resubmit = models.BooleanField(default=False)
    is_published = models.BooleanField(default=False, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_homeworks",
    )
    reminded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "group", "is_published"])]


class HomeworkAttachment(TenantModel):
    homework = models.ForeignKey(Homework, on_delete=models.CASCADE, related_name="attachments")
    title = models.CharField(max_length=200, blank=True, default="")
    file = models.FileField(upload_to=homework_upload_path, max_length=300, blank=True, null=True)
    url = models.URLField(max_length=500, blank=True, default="")
    original_name = models.CharField(max_length=255, blank=True, default="")
    size = models.PositiveBigIntegerField(default=0)

    class Meta:
        ordering = ["created_at"]


class HomeworkSubmission(TenantModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        SUBMITTED = "submitted", "Submitted"
        LATE = "late", "Late"
        RETURNED = "returned", "Returned"
        GRADED = "graded", "Graded"

    homework = models.ForeignKey(Homework, on_delete=models.CASCADE, related_name="submissions")
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="homework_submissions"
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.DRAFT, db_index=True
    )
    text = models.TextField(blank=True, default="")
    link = models.URLField(max_length=500, blank=True, default="")
    submitted_at = models.DateTimeField(null=True, blank=True)
    score = models.PositiveIntegerField(null=True, blank=True)
    feedback = models.TextField(blank=True, default="")
    graded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="graded_homework_submissions",
    )
    graded_at = models.DateTimeField(null=True, blank=True)
    # 0 until the first hand-in; every (re)submission increments it.
    attempt = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["-updated_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["homework", "student"], name="homework_unique_submission"
            )
        ]


class SubmissionFile(TenantModel):
    submission = models.ForeignKey(
        HomeworkSubmission, on_delete=models.CASCADE, related_name="files"
    )
    file = models.FileField(upload_to=homework_upload_path, max_length=300)
    original_name = models.CharField(max_length=255)
    size = models.PositiveBigIntegerField(default=0)
    content_type = models.CharField(max_length=100, blank=True, default="")

    class Meta:
        ordering = ["created_at"]
