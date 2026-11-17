from rest_framework.permissions import IsAuthenticated
from rest_framework.viewsets import ModelViewSet, ReadOnlyModelViewSet

from .permissions import HasActiveTenantLicense, HasTenantFeature, TenantMemberPermission


class TenantModelViewSet(ModelViewSet):
    permission_classes = [
        IsAuthenticated,
        TenantMemberPermission,
        HasActiveTenantLicense,
        HasTenantFeature,
    ]

    def get_queryset(self):
        return super().get_queryset().filter(tenant=self.request.tenant)

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant)


class TenantReadOnlyModelViewSet(ReadOnlyModelViewSet):
    permission_classes = [
        IsAuthenticated,
        TenantMemberPermission,
        HasActiveTenantLicense,
        HasTenantFeature,
    ]

    def get_queryset(self):
        return super().get_queryset().filter(tenant=self.request.tenant)
