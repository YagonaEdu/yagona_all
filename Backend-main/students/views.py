from core.viewsets import TenantModelViewSet
from tenants.models import Membership

from .models import Guardian, Student, StudentGuardian
from .serializers import GuardianSerializer, StudentGuardianSerializer, StudentSerializer
from .services import linked_student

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


class GuardianViewSet(TenantModelViewSet):
    queryset = Guardian.objects.all()
    serializer_class = GuardianSerializer
    search_fields = ["full_name", "phone", "email"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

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
