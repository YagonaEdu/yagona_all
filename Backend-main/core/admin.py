from django.contrib import admin
from django.core.exceptions import PermissionDenied

from tenants.models import Tenant


class TenantAdmin(admin.ModelAdmin):
    """Keep tenant staff inside centers where they have an active membership."""

    def allowed_tenants(self, request):
        if request.user.is_superuser:
            return Tenant.objects.all()
        return Tenant.objects.filter(
            memberships__user=request.user,
            memberships__is_active=True,
        ).distinct()

    def get_queryset(self, request):
        queryset = super().get_queryset(request)
        if request.user.is_superuser:
            return queryset
        return queryset.filter(tenant__in=self.allowed_tenants(request))

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        related_model = db_field.remote_field.model
        allowed = self.allowed_tenants(request)
        if related_model is Tenant:
            kwargs["queryset"] = allowed
        elif any(field.name == "tenant" for field in related_model._meta.fields):
            kwargs["queryset"] = related_model.objects.filter(tenant__in=allowed)
        return super().formfield_for_foreignkey(db_field, request, **kwargs)

    def save_model(self, request, obj, form, change):
        if not request.user.is_superuser and obj.tenant_id not in set(
            self.allowed_tenants(request).values_list("id", flat=True)
        ):
            raise PermissionDenied
        super().save_model(request, obj, form, change)
