from types import SimpleNamespace

from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import BasePermission

from core.exceptions import FeatureNotEnabled
from tenants.entitlements import enforce_tenant_license_access, tenant_has_feature


class TenantMemberPermission(BasePermission):
    message = "Active tenant membership is required."

    def has_permission(self, request, view):
        from tenants.models import Membership

        if not getattr(request, "tenant_id", None):
            raise ValidationError({"tenant": "X-Tenant-ID header is required."})
        if request.tenant is None:
            raise NotFound("Tenant not found.")
        membership = Membership.objects.filter(
            tenant=request.tenant, user=request.user, is_active=True
        ).first()
        if membership is None and request.user.is_superuser:
            request.membership = SimpleNamespace(
                id=None,
                role=Membership.Role.OWNER,
                tenant=request.tenant,
                user=request.user,
                is_active=True,
            )
            return True
        if membership is None:
            raise NotFound("Tenant not found.")
        request.membership = membership
        role_permissions = getattr(view, "role_permissions", {})
        allowed_roles = role_permissions.get(getattr(view, "action", None)) or getattr(
            view, "allowed_roles", None
        )
        return allowed_roles is None or membership.role in allowed_roles


class HasActiveTenantLicense(BasePermission):
    """Deny tenant business APIs when the resolved tenant license is restricted.

    Runs after TenantMemberPermission so non-members never learn license state.
    Runs before HasTenantFeature so license denials win over feature_not_enabled.
    Views may set ``tenant_license_exempt = True`` (e.g. GET /tenant/access).
    """

    def has_permission(self, request, view):
        if getattr(view, "tenant_license_exempt", False):
            return True
        if request.method == "OPTIONS":
            return True
        tenant = getattr(request, "tenant", None)
        if tenant is None:
            return True
        if getattr(request, "_tenant_license_checked", False):
            return True
        status = enforce_tenant_license_access(tenant)
        request._tenant_license_checked = True
        request._tenant_license_status = status
        return True


class HasTenantFeature(BasePermission):
    """Enforce view.required_feature against Tenant.includes_* fields.

    Views declare ``required_feature`` (e.g. ``"crm"``). When unset, this
    permission is a no-op. Evaluation uses the request tenant already resolved
    by middleware — no per-object queries.
    """

    def has_permission(self, request, view):
        feature = getattr(view, "required_feature", None)
        if not feature:
            return True
        tenant = getattr(request, "tenant", None)
        if tenant is None:
            return True
        if not tenant_has_feature(tenant, feature):
            raise FeatureNotEnabled(feature)
        return True


class IsPlatformAdmin(BasePermission):
    message = "Yagona platform admin access is required."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_superuser)
