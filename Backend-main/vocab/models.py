from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.models import TenantModel


class VocabList(TenantModel):
    course = models.ForeignKey(
        "academics.Course",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="vocab_lists",
    )
    group = models.ForeignKey(
        "academics.Group",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="vocab_lists",
    )
    title = models.CharField(max_length=200)
    level = models.CharField(max_length=40, blank=True, default="")
    description = models.TextField(blank=True, default="")
    is_published = models.BooleanField(default=False, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="vocab_lists",
    )

    class Meta:
        ordering = ["-created_at"]


class VocabWord(TenantModel):
    list = models.ForeignKey(VocabList, on_delete=models.CASCADE, related_name="words")
    term = models.CharField(max_length=200)
    # Several accepted translations are separated with "|".
    translation = models.CharField(max_length=300)
    transcription = models.CharField(max_length=120, blank=True, default="")
    example = models.TextField(blank=True, default="")
    part_of_speech = models.CharField(max_length=40, blank=True, default="")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "created_at"]


class VocabExam(TenantModel):
    class Mode(models.TextChoices):
        CHOICE = "choice", "Choice"
        TYPING = "typing", "Typing"
        MIXED = "mixed", "Mixed"

    class Direction(models.TextChoices):
        TERM_TO_TRANSLATION = "term_to_translation", "Term → translation"
        TRANSLATION_TO_TERM = "translation_to_term", "Translation → term"
        BOTH = "both", "Both"

    list = models.ForeignKey(VocabList, on_delete=models.PROTECT, related_name="exams")
    group = models.ForeignKey(
        "academics.Group", on_delete=models.PROTECT, related_name="vocab_exams"
    )
    title = models.CharField(max_length=200)
    mode = models.CharField(max_length=10, choices=Mode.choices, default=Mode.CHOICE)
    direction = models.CharField(
        max_length=25, choices=Direction.choices, default=Direction.TERM_TO_TRANSLATION
    )
    questions_count = models.PositiveSmallIntegerField(default=20)
    time_limit_sec = models.PositiveIntegerField(default=600)
    opens_at = models.DateTimeField(null=True, blank=True)
    closes_at = models.DateTimeField(null=True, blank=True)
    # Null means unlimited attempts.
    attempts_allowed = models.PositiveSmallIntegerField(null=True, blank=True, default=1)
    pass_score = models.PositiveSmallIntegerField(default=70)
    shuffle = models.BooleanField(default=True)
    is_published = models.BooleanField(default=False, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="vocab_exams",
    )
    opened_notified_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "group", "is_published"])]


class VocabAttempt(TenantModel):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In progress"
        FINISHED = "finished", "Finished"
        EXPIRED = "expired", "Expired"

    exam = models.ForeignKey(VocabExam, on_delete=models.CASCADE, related_name="attempts")
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="vocab_attempts"
    )
    started_at = models.DateTimeField(default=timezone.now)
    deadline_at = models.DateTimeField()
    finished_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.IN_PROGRESS, db_index=True
    )
    score_percent = models.PositiveSmallIntegerField(null=True, blank=True)
    correct_count = models.PositiveSmallIntegerField(default=0)
    total = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["-started_at"]
        indexes = [models.Index(fields=["exam", "student", "status"])]
        constraints = [
            # A double-click on "Start" must never open two parallel attempts.
            models.UniqueConstraint(
                fields=["exam", "student"],
                condition=Q(status="in_progress"),
                name="vocab_one_attempt_in_progress",
            )
        ]


class VocabAnswer(TenantModel):
    class QuestionType(models.TextChoices):
        CHOICE = "choice", "Choice"
        TYPING = "typing", "Typing"

    attempt = models.ForeignKey(VocabAttempt, on_delete=models.CASCADE, related_name="answers")
    word = models.ForeignKey(
        VocabWord, null=True, blank=True, on_delete=models.SET_NULL, related_name="answers"
    )
    order = models.PositiveSmallIntegerField(default=0)
    question_type = models.CharField(max_length=10, choices=QuestionType.choices)
    direction = models.CharField(max_length=25, choices=VocabExam.Direction.choices)
    prompt = models.CharField(max_length=300)
    options = models.JSONField(default=list, blank=True)
    # Snapshot of the right answer ("|"-separated). Never sent before the attempt ends.
    expected = models.CharField(max_length=300)
    given_answer = models.CharField(max_length=300, blank=True, default="")
    is_correct = models.BooleanField(null=True, blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["order"]


class VocabProgress(TenantModel):
    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="vocab_progress"
    )
    word = models.ForeignKey(VocabWord, on_delete=models.CASCADE, related_name="progress")
    box = models.PositiveSmallIntegerField(default=1)
    next_review_at = models.DateTimeField(default=timezone.now)
    correct_streak = models.PositiveSmallIntegerField(default=0)
    last_reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["student", "word"], name="vocab_unique_progress")
        ]
        indexes = [models.Index(fields=["student", "next_review_at"])]
