"""Self-tests: practice quizzes a student builds for themselves.

The source is a vocabulary list the student may read (words, sentences or a mix) or a
teaching material of their teacher or centre (the AI writes choice / short-answer
questions from it). No timer; every answer is checked at once and explained. Teachers
see their students' results.
"""

from django.db import models

from core.models import TenantModel


class SelfTest(TenantModel):
    class Source(models.TextChoices):
        VOCAB = "vocab", "Vocabulary list"
        MATERIAL = "material", "Teaching material"

    class Kind(models.TextChoices):
        WORDS = "words", "Words"
        SENTENCES = "sentences", "Sentences"
        MIX = "mix", "Mix"
        CHOICE = "choice", "Choice"
        SHORT = "short", "Short answer"

    class Status(models.TextChoices):
        IN_PROGRESS = "in_progress", "In progress"
        FINISHED = "finished", "Finished"

    student = models.ForeignKey(
        "students.Student", on_delete=models.CASCADE, related_name="self_tests"
    )
    source = models.CharField(max_length=10, choices=Source.choices)
    vocab_list = models.ForeignKey(
        "vocab.VocabList",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="self_tests",
    )
    material = models.ForeignKey(
        "assignments.TeachingMaterial",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="self_tests",
    )
    # Kept so the history reads well after the list or material is deleted.
    source_title = models.CharField(max_length=200)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.IN_PROGRESS, db_index=True
    )
    total = models.PositiveSmallIntegerField(default=0)
    correct_count = models.PositiveSmallIntegerField(default=0)
    score_percent = models.PositiveSmallIntegerField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    # Questions written without a language model (no AI key): simpler, still correct.
    is_demo = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "student", "status"])]


class SelfTestQuestion(TenantModel):
    class Type(models.TextChoices):
        CHOICE = "choice", "Choice"
        TYPING = "typing", "Typing"
        SENTENCE = "sentence", "Sentence"
        SHORT = "short", "Short answer"

    test = models.ForeignKey(SelfTest, on_delete=models.CASCADE, related_name="questions")
    order = models.PositiveSmallIntegerField(default=0)
    question_type = models.CharField(max_length=10, choices=Type.choices)
    prompt = models.CharField(max_length=600)
    options = models.JSONField(default=list, blank=True)
    # choice: the right option; typing: accepted answers "a|b"; sentence: the word;
    # short: the model answer. Shown to the student only after they answer.
    expected = models.CharField(max_length=500)
    explanation = models.TextField(blank=True, default="")
    word = models.ForeignKey(
        "vocab.VocabWord",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="self_test_questions",
    )
    given_answer = models.TextField(blank=True, default="")
    is_correct = models.BooleanField(null=True, blank=True)
    feedback = models.TextField(blank=True, default="")
    answered_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["order"]
