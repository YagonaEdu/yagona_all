from django.contrib import admin

from core.admin import TenantAdmin

from .models import Attendance


@admin.register(Attendance)
class AttendanceAdmin(TenantAdmin):
    list_display = ["lesson", "student", "status", "marked_by", "updated_at"]
    list_filter = ["tenant", "status"]
    search_fields = ["student__full_name", "lesson__group__name"]
