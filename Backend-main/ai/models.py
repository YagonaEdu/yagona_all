from django.db import models

from core.models import TenantModel


class AIUsage(TenantModel):
    """One call to the language model (or its demo stand-in). Basis for future AI pricing."""

    feature = models.CharField(max_length=50)
    provider = models.CharField(max_length=30)
    model_name = models.CharField(max_length=100, blank=True, default="")
    input_tokens = models.PositiveIntegerField(default=0)
    output_tokens = models.PositiveIntegerField(default=0)
    is_demo = models.BooleanField(default=False)
    success = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        "tenants.Membership",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ai_usage",
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["tenant", "feature", "created_at"]),
            # Platform-wide usage reports filter by date across all centres.
            models.Index(fields=["created_at"], name="ai_aiusage_created_idx"),
        ]

    def __str__(self):
        return f"{self.feature} · {self.provider}"


class NotebookCheck(TenantModel):
    """AI check of a photographed notebook page. The photo itself is never stored."""

    class Language(models.TextChoices):
        UZ = "uz", "O‘zbekcha"
        RU = "ru", "Русский"
        EN = "en", "English"

    created_by = models.ForeignKey(
        "tenants.Membership",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notebook_checks",
    )
    student = models.ForeignKey(
        "students.Student",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notebook_checks",
    )
    # The class the work belongs to: weak topics of a group count only its own checks.
    group = models.ForeignKey(
        "academics.Group",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notebook_checks",
    )
    homework_submission = models.ForeignKey(
        "homework.HomeworkSubmission",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="notebook_checks",
    )
    task = models.TextField(blank=True, default="")
    answer_key = models.TextField(blank=True, default="")
    max_score = models.DecimalField(max_digits=5, decimal_places=1, default=5)
    language = models.CharField(max_length=2, choices=Language.choices, default=Language.UZ)
    result = models.JSONField(default=dict, blank=True)
    ai_score = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
    final_score = models.DecimalField(max_digits=5, decimal_places=1, null=True, blank=True)
    teacher_comment = models.TextField(blank=True, default="")
    reviewed_by = models.ForeignKey(
        "tenants.Membership",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_notebook_checks",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    topic = models.CharField(max_length=120, blank=True, default="")
    is_demo = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "student", "created_at"])]

    def __str__(self):
        return f"{self.topic or 'check'} · {self.ai_score}/{self.max_score}"


class MistakeRecord(TenantModel):
    """One mistake found in a check: raw material for a student's knowledge map."""

    class Type(models.TextChoices):
        SIGN_ERROR = "sign_error", "Sign error"
        ARITHMETIC = "arithmetic", "Arithmetic"
        FORMULA = "formula", "Formula"
        GRAMMAR = "grammar", "Grammar"
        SPELLING = "spelling", "Spelling"
        LOGIC = "logic", "Logic"
        OTHER = "other", "Other"

    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="mistakes"
    )
    # Not "check": that name would shadow Django's Model.check() used by system checks.
    notebook_check = models.ForeignKey(
        NotebookCheck, on_delete=models.CASCADE, related_name="mistakes"
    )
    topic = models.CharField(max_length=120, blank=True, default="")
    mistake_type = models.CharField(max_length=20, choices=Type.choices, default=Type.OTHER)
    description = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "student", "created_at"])]


class TutorChat(TenantModel):
    """A saved Yagona AI conversation of one student (like chats in other AI apps)."""

    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="tutor_chats"
    )
    title = models.CharField(max_length=120, blank=True, default="")
    # [{"role": "user"|"assistant", "text": str, "lab": [...]}] — oldest first
    messages = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["tenant", "student", "updated_at"])]

    def __str__(self):
        return self.title or "chat"
