from django.contrib import admin

from core.admin import TenantAdmin as TenantScopedAdmin

from .models import Membership, Tenant


class MembershipInline(admin.TabularInline):
    model = Membership
    extra = 0


@admin.register(Tenant)
class TenantAdmin(admin.ModelAdmin):
    list_display = ["name", "slug", "plan", "licensed_until", "is_active"]
    list_filter = ["plan", "is_active", "includes_crm", "includes_app"]
    search_fields = ["name", "slug"]
    inlines = [MembershipInline]

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if request.user.is_superuser:
            return queryset
        return queryset.filter(
            memberships__user=request.user,
            memberships__is_active=True,
        ).distinct()


@admin.register(Membership)
class MembershipAdmin(TenantScopedAdmin):
    list_display = ["tenant", "user", "role", "is_active"]
    list_filter = ["role", "is_active", "tenant"]
    search_fields = ["user__email", "user__phone", "tenant__name"]
