from django.db import transaction
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from core.viewsets import TenantModelViewSet
from tenants.models import Membership

from .models import Guardian, Student, StudentGuardian
from .serializers import GuardianSerializer, StudentGuardianSerializer, StudentSerializer
from .services import (
    linked_student,
    provision_guardian_login,
    revoke_guardian_login,
    temporary_guardian_password,
)

WRITE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]


def _is_student(membership):
    return bool(membership and membership.role == Membership.Role.STUDENT)


class StudentViewSet(TenantModelViewSet):
    queryset = Student.objects.all()
    serializer_class = StudentSerializer
    filterset_fields = ["status"]
    search_fields = ["full_name", "phone", "email"]
    ordering_fields = ["full_name", "created_at", "updated_at"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            return queryset.filter(id=student.id)
        if _is_student(membership):
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(
                enrollments__group__teacher=membership,
                enrollments__status="active",
            ).distinct()
        return queryset

    def destroy(self, request, *args, **kwargs):
        student = self.get_object()
        with transaction.atomic():
            user_id = student.user_id
            tenant = student.tenant
            student.delete()
            if user_id and not Student.objects.filter(tenant=tenant, user_id=user_id).exists():
                Membership.objects.filter(
                    tenant=tenant, user_id=user_id, role=Membership.Role.STUDENT
                ).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class GuardianViewSet(TenantModelViewSet):
    queryset = Guardian.objects.all()
    serializer_class = GuardianSerializer
    search_fields = ["full_name", "phone", "email"]
    role_permissions = {
        action: WRITE_ROLES
        for action in ["create", "update", "partial_update", "destroy", "access"]
    }

    def destroy(self, request, *args, **kwargs):
        guardian = self.get_object()
        with transaction.atomic():
            revoke_guardian_login(guardian)
            guardian.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post", "delete"])
    def access(self, request, pk=None):
        """POST: open the parent cabinet (or reset to a new temporary password).
        DELETE: close it. The temporary password is returned once, like a student's."""
        guardian = self.get_object()
        if request.method == "DELETE":
            revoke_guardian_login(guardian)
            return Response(status=status.HTTP_204_NO_CONTENT)
        with transaction.atomic():
            password = temporary_guardian_password(guardian)
            user = provision_guardian_login(guardian, password)
        data = GuardianSerializer(guardian, context={"request": request}).data
        data["login"] = user.phone or ""
        if user.temporary_password_set:
            data["temporary_password"] = password
        return Response(data)

    def get_queryset(self):
        queryset = super().get_queryset().order_by("full_name", "id")
        membership = getattr(self.request, "membership", None)
        if _is_student(membership):
            # A student sees only their own guardians, never other families' contacts.
            student = linked_student(self.request)
            return queryset.filter(student_links__student=student) if student else queryset.none()
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(
                student_links__student__enrollments__group__teacher=membership,
                student_links__student__enrollments__status="active",
            ).distinct()
        return queryset


class StudentGuardianViewSet(TenantModelViewSet):
    queryset = StudentGuardian.objects.select_related("student", "guardian").order_by(
        "student__full_name", "id"
    )
    serializer_class = StudentGuardianSerializer
    filterset_fields = ["student", "guardian", "is_primary"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        if _is_student(membership):
            student = linked_student(self.request)
            return queryset.filter(student=student) if student else queryset.none()
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(
                student__enrollments__group__teacher=membership,
                student__enrollments__status="active",
            ).distinct()
        return queryset
