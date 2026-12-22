from django.shortcuts import get_object_or_404
from rest_framework import mixins, status, viewsets
from rest_framework.exceptions import MethodNotAllowed, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from core.permissions import HasActiveTenantLicense, TenantMemberPermission

from .models import NON_STAFF_ROLES, Membership, SalaryRecord
from .serializers import (
    SalaryRecordSerializer,
    StaffCreateSerializer,
    StaffSerializer,
    normalize_salary_period,
)

STAFF_READ_ROLES = [
    Membership.Role.OWNER,
    Membership.Role.ADMIN,
    Membership.Role.ACCOUNTANT,
    Membership.Role.TEACHER,
]
STAFF_HR_ROLES = [Membership.Role.OWNER]
STAFF_CREATE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]

PAYROLL_READ_ROLES = [Membership.Role.OWNER, Membership.Role.ACCOUNTANT]
PAYROLL_WRITE_ROLES = [Membership.Role.OWNER]


class StaffViewSet(
    mixins.ListModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    serializer_class = StaffSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    role_permissions = {
        "list": STAFF_READ_ROLES,
        "retrieve": STAFF_READ_ROLES,
        "create": STAFF_CREATE_ROLES,
        "update": STAFF_HR_ROLES,
        # Non-owners reach partial_update only to edit their own position (checked inside).
        "partial_update": STAFF_READ_ROLES,
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema generation
            return Membership.objects.none()
        return (
            Membership.objects.filter(tenant=self.request.tenant)
            .exclude(role__in=NON_STAFF_ROLES)
            .select_related("user")
        )

    def create(self, request, *args, **kwargs):
        serializer = StaffCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        membership = serializer.save()
        return Response(StaffSerializer(membership).data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        membership = request.membership
        instance = self.get_object()
        if membership.role != Membership.Role.OWNER:
            # Everyone but the owner may only rename their own position.
            if str(instance.id) != str(membership.id):
                raise PermissionDenied("Недостаточно прав для изменения сотрудника.")
            data = {key: value for key, value in request.data.items() if key == "position"}
            if not data:
                raise PermissionDenied("Недостаточно прав для изменения сотрудника.")
            serializer = self.get_serializer(instance, data=data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(serializer.data)
        return super().partial_update(request, *args, **kwargs)


class SalaryRecordViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    serializer_class = SalaryRecordSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    role_permissions = {
        "list": PAYROLL_READ_ROLES,
        "retrieve": PAYROLL_READ_ROLES,
        "create": PAYROLL_WRITE_ROLES,
        "update": PAYROLL_WRITE_ROLES,
        "partial_update": PAYROLL_WRITE_ROLES,
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema generation
            return SalaryRecord.objects.none()
        queryset = SalaryRecord.objects.filter(tenant=self.request.tenant).select_related(
            "membership__user"
        )
        period = self.request.query_params.get("period")
        if period:
            queryset = queryset.filter(period=normalize_salary_period(period))
        membership_id = self.request.query_params.get("membership")
        if membership_id:
            queryset = queryset.filter(membership_id=membership_id)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset.order_by("-period", "membership_id")

    def destroy(self, request, *args, **kwargs):
        raise MethodNotAllowed("DELETE", "Salary records cannot be deleted.")

    def create(self, request, *args, **kwargs):
        membership_id = request.data.get("membership")
        period = request.data.get("period")
        if not membership_id or not period:
            return super().create(request, *args, **kwargs)
        membership = get_object_or_404(
            Membership,
            id=membership_id,
            tenant=request.tenant,
        )
        if membership.role == Membership.Role.STUDENT:
            return Response(
                {"membership": "Invalid staff member."}, status=status.HTTP_400_BAD_REQUEST
            )
        normalized_period = normalize_salary_period(period)
        existing = SalaryRecord.objects.filter(
            tenant=request.tenant,
            membership=membership,
            period=normalized_period,
        ).first()
        if existing:
            serializer = self.get_serializer(existing, data=request.data, partial=True)
            serializer.is_valid(raise_exception=True)
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        return super().create(request, *args, **kwargs)
