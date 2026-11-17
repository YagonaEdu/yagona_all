from django.contrib import admin

from core.admin import TenantAdmin

from .models import Lead, LeadActivity, LeadStage, Tag


class LeadActivityInline(admin.TabularInline):
    model = LeadActivity
    extra = 0


@admin.register(Lead)
class LeadAdmin(TenantAdmin):
    list_display = ["full_name", "tenant", "stage", "source", "assigned_to", "created_at"]
    list_filter = ["tenant", "stage", "source"]
    search_fields = ["full_name", "phone", "email"]
    inlines = [LeadActivityInline]


admin.site.register(LeadStage, TenantAdmin)
admin.site.register(Tag, TenantAdmin)
