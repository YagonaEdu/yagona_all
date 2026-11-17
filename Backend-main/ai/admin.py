from django.contrib import admin

from .models import AIUsage, NotebookCheck


@admin.register(AIUsage)
class AIUsageAdmin(admin.ModelAdmin):
    list_display = [
        "created_at",
        "tenant",
        "feature",
        "provider",
        "model_name",
        "input_tokens",
        "output_tokens",
        "is_demo",
        "success",
    ]
    list_filter = ["feature", "provider", "is_demo", "success"]
    readonly_fields = [field.name for field in AIUsage._meta.fields]


@admin.register(NotebookCheck)
class NotebookCheckAdmin(admin.ModelAdmin):
    list_display = ["created_at", "tenant", "student", "topic", "ai_score", "final_score"]
    list_filter = ["is_demo", "language"]
    readonly_fields = [field.name for field in NotebookCheck._meta.fields]
