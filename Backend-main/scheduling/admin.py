from django.contrib import admin

from core.admin import TenantAdmin

from .models import Lesson, ScheduleRule


@admin.register(Lesson)
class LessonAdmin(TenantAdmin):
    list_display = ["group", "tenant", "teacher", "room", "starts_at", "status"]
    list_filter = ["tenant", "status", "teacher", "room"]
    search_fields = ["group__name", "topic"]


admin.site.register(ScheduleRule, TenantAdmin)
