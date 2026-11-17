from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import HasActiveTenantLicense, TenantMemberPermission
from tenants.entitlements import build_tenant_access_payload
from tenants.models import Membership

from .serializers import TenantSettingsSerializer

SETTINGS_READ_ROLES = [
    Membership.Role.OWNER,
    Membership.Role.ADMIN,
    Membership.Role.ACCOUNTANT,
    Membership.Role.TEACHER,
]
SETTINGS_WRITE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]

# Same education roles that can open EducationAdminLayout.
ACCESS_READ_ROLES = [
    Membership.Role.OWNER,
    Membership.Role.ADMIN,
    Membership.Role.ACCOUNTANT,
    Membership.Role.TEACHER,
]


class TenantAccessView(APIView):
    """Minimal current-tenant entitlement bootstrap for education layouts."""

    permission_classes = [IsAuthenticated, TenantMemberPermission]
    tenant_license_exempt = True

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request):
        membership = request.membership
        if membership.role not in ACCESS_READ_ROLES:
            return Response({"detail": "Permission denied."}, status=403)
        return Response(build_tenant_access_payload(request.tenant))


class TenantSettingsView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(responses=TenantSettingsSerializer)
    def get(self, request):
        membership = request.membership
        if membership.role not in SETTINGS_READ_ROLES:
            return Response({"detail": "Permission denied."}, status=403)
        serializer = TenantSettingsSerializer(request.tenant, context={"request": request})
        return Response(serializer.data)

    @extend_schema(request=TenantSettingsSerializer, responses=TenantSettingsSerializer)
    def patch(self, request):
        membership = request.membership
        if membership.role not in SETTINGS_WRITE_ROLES:
            return Response({"detail": "Permission denied."}, status=403)
        serializer = TenantSettingsSerializer(
            request.tenant,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class TenantSettingsResetBrandingView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(request=None, responses=TenantSettingsSerializer)
    def post(self, request):
        membership = request.membership
        if membership.role != Membership.Role.OWNER:
            return Response({"detail": "Permission denied."}, status=403)
        tenant = request.tenant
        if tenant.logo:
            tenant.logo.delete(save=False)
        tenant.logo = None
        tenant.primary_color = "#2563eb"
        tenant.secondary_color = "#0d9488"
        tenant.save(update_fields=["logo", "primary_color", "secondary_color", "updated_at"])
        serializer = TenantSettingsSerializer(tenant, context={"request": request})
        return Response(serializer.data)
