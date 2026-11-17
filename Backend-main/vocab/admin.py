from django.contrib import admin

from core.admin import TenantAdmin

from .models import VocabAttempt, VocabExam, VocabList, VocabWord


class VocabWordInline(admin.TabularInline):
    model = VocabWord
    extra = 0
    fields = ("order", "term", "translation", "transcription", "example")


@admin.register(VocabList)
class VocabListAdmin(TenantAdmin):
    list_display = ("title", "course", "group", "level", "is_published", "tenant")
    list_filter = ("is_published", "tenant")
    search_fields = ("title",)
    inlines = [VocabWordInline]


@admin.register(VocabExam)
class VocabExamAdmin(TenantAdmin):
    list_display = ("title", "group", "mode", "opens_at", "closes_at", "is_published", "tenant")
    list_filter = ("is_published", "mode", "tenant")


@admin.register(VocabAttempt)
class VocabAttemptAdmin(TenantAdmin):
    list_display = ("exam", "student", "status", "score_percent", "started_at", "tenant")
    list_filter = ("status", "tenant")
