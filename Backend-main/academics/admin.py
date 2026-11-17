from django.contrib import admin

from core.admin import TenantAdmin

from .models import Course, Enrollment, Group, Room


@admin.register(Group)
class GroupAdmin(TenantAdmin):
    list_display = ["name", "tenant", "course", "teacher", "capacity", "status"]
    list_filter = ["tenant", "status", "course"]
    search_fields = ["name", "course__name"]


admin.site.register(Course, TenantAdmin)
admin.site.register(Room, TenantAdmin)
admin.site.register(Enrollment, TenantAdmin)
