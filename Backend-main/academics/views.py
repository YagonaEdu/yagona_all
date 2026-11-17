from django.db.models import Count, Q

from core.viewsets import TenantModelViewSet
from students.services import linked_student
from tenants.models import Membership

from .models import Course, Enrollment, Group, Room
from .serializers import CourseSerializer, EnrollmentSerializer, GroupSerializer, RoomSerializer

WRITE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]


class CourseViewSet(TenantModelViewSet):
    queryset = Course.objects.all()
    serializer_class = CourseSerializer
    filterset_fields = ["is_active"]
    search_fields = ["name"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            return queryset.filter(
                groups__enrollments__student=student,
                groups__enrollments__status="active",
            ).distinct()
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(groups__teacher=membership).distinct()
        return queryset


class RoomViewSet(TenantModelViewSet):
    queryset = Room.objects.all()
    serializer_class = RoomSerializer
    filterset_fields = ["is_active"]
    search_fields = ["name"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            return queryset.filter(
                lessons__group__enrollments__student=student,
                lessons__group__enrollments__status="active",
            ).distinct()
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(lessons__teacher=membership).distinct()
        return queryset


class GroupViewSet(TenantModelViewSet):
    queryset = Group.objects.select_related("course", "teacher").annotate(
        active_students=Count("enrollments", filter=Q(enrollments__status=Enrollment.Status.ACTIVE))
    )
    serializer_class = GroupSerializer
    filterset_fields = ["course", "teacher", "status"]
    search_fields = ["name", "course__name"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            return queryset.filter(
                enrollments__student=student, enrollments__status="active"
            ).distinct()
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(teacher=membership)
        return queryset


class EnrollmentViewSet(TenantModelViewSet):
    queryset = Enrollment.objects.select_related("student", "group")
    serializer_class = EnrollmentSerializer
    filterset_fields = ["student", "group", "status"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            return queryset.filter(student=student)
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(group__teacher=membership)
        return queryset
