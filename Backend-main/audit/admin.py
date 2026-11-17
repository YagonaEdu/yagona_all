from django.contrib import admin

from core.admin import TenantAdmin

from .models import AuditLog


@admin.register(AuditLog)
class AuditLogAdmin(TenantAdmin):
    list_display = ["created_at", "tenant", "actor", "action", "entity_type", "entity_id"]
    list_filter = ["tenant", "action", "entity_type"]
    search_fields = ["entity_id", "actor__email", "actor__phone"]
    readonly_fields = [field.name for field in AuditLog._meta.fields]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
