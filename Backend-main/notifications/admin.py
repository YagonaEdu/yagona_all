from django.contrib import admin

from core.admin import TenantAdmin

from .models import NotificationContact, NotificationOutbox, NotificationTemplate


@admin.register(NotificationOutbox)
class NotificationOutboxAdmin(TenantAdmin):
    list_display = ["created_at", "tenant", "contact", "status", "attempts", "sent_at"]
    list_filter = ["tenant", "status"]
    readonly_fields = ["attempts", "last_error", "sent_at"]


admin.site.register(NotificationContact, TenantAdmin)
admin.site.register(NotificationTemplate, TenantAdmin)
