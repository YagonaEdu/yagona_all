from django.contrib import admin

from .models import SelfTest


@admin.register(SelfTest)
class SelfTestAdmin(admin.ModelAdmin):
    list_display = ["source_title", "student", "kind", "status", "score_percent", "created_at"]
    list_filter = ["source", "kind", "status"]
    search_fields = ["source_title", "student__full_name"]
