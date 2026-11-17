"""
General Mathematics module.

Two halves:
- The library (category → topic → lesson → blocks and exercises) is shared by the
  whole platform and has no tenant. It is written once, by platform admins, and
  every centre that turns the module on gets the same content.
- Access, progress and attempts belong to a centre (TenantModel) and to one student.

Texts are stored per language as {"ru": "...", "uz": "...", "en": "..."}; the API
picks one language and falls back to Russian. Lesson text is Markdown with LaTeX
between $...$ (inline) or $$...$$ (display), rendered on the client with KaTeX.
"""

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.models import TenantModel, TimeStampedModel, UUIDModel


class LibraryModel(UUIDModel, TimeStampedModel):
    order = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=False, db_index=True)

    class Meta:
        abstract = True


# --- library -------------------------------------------------------------------


class MathCategory(LibraryModel):
    slug = models.SlugField(max_length=80, unique=True)
    title = models.JSONField(default=dict)
    description = models.JSONField(default=dict, blank=True)
    icon = models.CharField(max_length=40, blank=True, default="")

    class Meta:
        ordering = ["order", "slug"]
        verbose_name_plural = "math categories"

    def __str__(self):
        return self.title.get("ru") or self.slug


class MathTopic(LibraryModel):
    category = models.ForeignKey(MathCategory, on_delete=models.CASCADE, related_name="topics")
    slug = models.SlugField(max_length=80, unique=True)
    title = models.JSONField(default=dict)
    description = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["category__order", "order", "slug"]

    def __str__(self):
        return self.title.get("ru") or self.slug


class MathLesson(LibraryModel):
    topic = models.ForeignKey(MathTopic, on_delete=models.CASCADE, related_name="lessons")
    slug = models.SlugField(max_length=80, unique=True)
    title = models.JSONField(default=dict)
    summary = models.JSONField(default=dict, blank=True)
    minutes = models.PositiveSmallIntegerField(default=15)
    # Share of quiz answers needed to complete the lesson.
    pass_score = models.PositiveSmallIntegerField(default=70)

    class Meta:
        ordering = ["topic__category__order", "topic__order", "order", "slug"]

    def __str__(self):
        return self.title.get("ru") or self.slug


class LessonBlock(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        THEORY = "theory", "Theory"
        FORMULA = "formula", "Formula"
        EXAMPLE = "example", "Worked example"
        NOTE = "note", "Note"

    lesson = models.ForeignKey(MathLesson, on_delete=models.CASCADE, related_name="blocks")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    order = models.PositiveIntegerField(default=0)
    title = models.JSONField(default=dict, blank=True)
    # Theory/note: Markdown + LaTeX. Formula: LaTeX of the formula itself.
    body = models.JSONField(default=dict, blank=True)
    # Worked example: [{"ru": "...", "uz": "..."}, ...], one entry per step.
    steps = models.JSONField(default=list, blank=True)

    class Meta:
        ordering = ["order"]


class MathExercise(UUIDModel, TimeStampedModel):
    class Purpose(models.TextChoices):
        PRACTICE = "practice", "Practice"
        QUIZ = "quiz", "Quiz"

    class Kind(models.TextChoices):
        NUMBER = "number", "Number"
        ROOTS = "roots", "Set of numbers"
        CHOICE = "choice", "Multiple choice"

    lesson = models.ForeignKey(MathLesson, on_delete=models.CASCADE, related_name="exercises")
    purpose = models.CharField(max_length=10, choices=Purpose.choices, default=Purpose.PRACTICE)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    order = models.PositiveIntegerField(default=0)
    prompt = models.JSONField(default=dict)
    # Choice only: [{"id": "a", "label": {"ru": "$x=2$"}}, ...].
    options = models.JSONField(default=list, blank=True)
    # Never sent to students before they answer:
    #   number: {"value": 2.5, "tolerance": 0.001, "unit": "%"}
    #   roots:  {"values": [2, -3], "tolerance": 0.001}   ([] = no solutions)
    #   choice: {"option": "b"}
    answer = models.JSONField(default=dict)
    hint = models.JSONField(default=dict, blank=True)
    explanation = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["purpose", "order"]

    def __str__(self):
        return f"{self.lesson.slug} · {self.purpose} #{self.order}"


# --- per centre ------------------------------------------------------------------


class MathAccess(TenantModel):
    """Turns the module on for a course, a group, or (both empty) the whole centre."""

    course = models.ForeignKey(
        "academics.Course", on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    group = models.ForeignKey(
        "academics.Group", on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    enabled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )

    class Meta:
        # One row per target; NULLs need their own conditions to stay unique on every database.
        constraints = [
            models.UniqueConstraint(
                fields=["tenant", "group"],
                condition=Q(group__isnull=False),
                name="mathlab_access_unique_group",
            ),
            models.UniqueConstraint(
                fields=["tenant", "course"],
                condition=Q(course__isnull=False, group__isnull=True),
                name="mathlab_access_unique_course",
            ),
            models.UniqueConstraint(
                fields=["tenant"],
                condition=Q(course__isnull=True, group__isnull=True),
                name="mathlab_access_unique_centre",
            ),
        ]


class LessonProgress(TenantModel):
    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In progress"
        COMPLETED = "completed", "Completed"

    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="math_progress"
    )
    lesson = models.ForeignKey(MathLesson, on_delete=models.CASCADE, related_name="progress")
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.IN_PROGRESS, db_index=True
    )
    started_at = models.DateTimeField(default=timezone.now)
    last_opened_at = models.DateTimeField(default=timezone.now)
    completed_at = models.DateTimeField(null=True, blank=True)
    time_spent_sec = models.PositiveIntegerField(default=0)
    best_quiz_score = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["student", "lesson"], name="mathlab_progress_unique"),
        ]
        indexes = [models.Index(fields=["student", "-last_opened_at"])]


class ExerciseAttempt(TenantModel):
    """One check of one practice answer; never edited, so counts can be trusted."""

    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="math_exercise_attempts"
    )
    exercise = models.ForeignKey(MathExercise, on_delete=models.CASCADE, related_name="attempts")
    lesson = models.ForeignKey(MathLesson, on_delete=models.CASCADE, related_name="+")
    given = models.CharField(max_length=200, blank=True, default="")
    is_correct = models.BooleanField()
    gave_up = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["student", "-created_at"])]


class QuizAttempt(TenantModel):
    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="math_quiz_attempts"
    )
    lesson = models.ForeignKey(MathLesson, on_delete=models.CASCADE, related_name="quiz_attempts")
    score_percent = models.PositiveSmallIntegerField()
    correct_count = models.PositiveSmallIntegerField()
    total = models.PositiveSmallIntegerField()
    passed = models.BooleanField()
    # [{"exercise": "<uuid>", "given": "...", "correct": true}, ...]
    answers = models.JSONField(default=list)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["student", "-created_at"])]
        constraints = [
            models.CheckConstraint(
                condition=Q(score_percent__lte=100), name="mathlab_quiz_score_le_100"
            ),
        ]
