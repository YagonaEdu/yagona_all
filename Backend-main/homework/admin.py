from django.contrib import admin

from core.admin import TenantAdmin

from .models import Homework, HomeworkAttachment, HomeworkSubmission, SubmissionFile


class HomeworkAttachmentInline(admin.TabularInline):
    model = HomeworkAttachment
    extra = 0
    fields = ("title", "file", "url", "size")


@admin.register(Homework)
class HomeworkAdmin(TenantAdmin):
    list_display = ("title", "group", "due_at", "is_published", "tenant")
    list_filter = ("is_published", "tenant")
    search_fields = ("title",)
    inlines = [HomeworkAttachmentInline]


class SubmissionFileInline(admin.TabularInline):
    model = SubmissionFile
    extra = 0
    fields = ("original_name", "file", "size", "content_type")


@admin.register(HomeworkSubmission)
class HomeworkSubmissionAdmin(TenantAdmin):
    list_display = ("homework", "student", "status", "attempt", "score", "tenant")
    list_filter = ("status", "tenant")
    inlines = [SubmissionFileInline]
