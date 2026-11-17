"""
Library editing for platform admins (superusers only: the content is shared by
every centre). Centre data — access and progress — is read-only here.
"""

from django import forms
from django.contrib import admin

from core.admin import TenantAdmin

from .checking import validate_answer
from .models import (
    LessonBlock,
    LessonProgress,
    MathAccess,
    MathCategory,
    MathExercise,
    MathLesson,
    MathTopic,
    QuizAttempt,
)


class SuperuserOnly:
    def has_module_permission(self, request):
        return request.user.is_superuser

    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser

    def has_add_permission(self, request, *args):
        return request.user.is_superuser

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser

    def has_delete_permission(self, request, obj=None):
        return request.user.is_superuser


class ExerciseForm(forms.ModelForm):
    class Meta:
        model = MathExercise
        fields = "__all__"

    def clean(self):
        data = super().clean()
        error = validate_answer(data.get("kind"), data.get("answer") or {}, data.get("options"))
        if error:
            raise forms.ValidationError(error)
        return data


class BlockInline(SuperuserOnly, admin.StackedInline):
    model = LessonBlock
    extra = 0
    fields = ("order", "kind", "title", "body", "steps")


class ExerciseInline(SuperuserOnly, admin.StackedInline):
    model = MathExercise
    form = ExerciseForm
    extra = 0
    fields = ("order", "purpose", "kind", "prompt", "options", "answer", "hint", "explanation")


@admin.register(MathCategory)
class MathCategoryAdmin(SuperuserOnly, admin.ModelAdmin):
    list_display = ("slug", "__str__", "order", "is_published")
    list_editable = ("order", "is_published")


@admin.register(MathTopic)
class MathTopicAdmin(SuperuserOnly, admin.ModelAdmin):
    list_display = ("slug", "__str__", "category", "order", "is_published")
    list_filter = ("category", "is_published")
    list_editable = ("order", "is_published")


@admin.register(MathLesson)
class MathLessonAdmin(SuperuserOnly, admin.ModelAdmin):
    list_display = ("slug", "__str__", "topic", "order", "minutes", "is_published")
    list_filter = ("topic__category", "is_published")
    search_fields = ("slug",)
    inlines = [BlockInline, ExerciseInline]


@admin.register(MathAccess)
class MathAccessAdmin(TenantAdmin):
    list_display = ("tenant", "course", "group", "created_at")
    list_filter = ("tenant",)


@admin.register(LessonProgress)
class LessonProgressAdmin(TenantAdmin):
    list_display = ("student", "lesson", "status", "best_quiz_score", "time_spent_sec", "tenant")
    list_filter = ("status", "tenant")


@admin.register(QuizAttempt)
class QuizAttemptAdmin(TenantAdmin):
    list_display = ("student", "lesson", "score_percent", "passed", "created_at", "tenant")
    list_filter = ("passed", "tenant")
