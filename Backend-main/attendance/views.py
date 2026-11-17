from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import HasActiveTenantLicense, TenantMemberPermission
from core.viewsets import TenantReadOnlyModelViewSet
from scheduling.models import Lesson
from students.services import linked_student
from tenants.models import Membership

from .models import Attendance
from .serializers import (
    AttendanceBatchSerializer,
    AttendanceHistorySerializer,
    AttendanceSerializer,
)
from .services import save_attendance_batch


class LessonAttendanceView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    allowed_roles = [
        Membership.Role.OWNER,
        Membership.Role.ADMIN,
        Membership.Role.TEACHER,
        Membership.Role.STUDENT,
    ]

    def get_lesson(self, request, lesson_id):
        queryset = Lesson.objects.filter(tenant=request.tenant, id=lesson_id)
        student = linked_student(request)
        if student:
            queryset = queryset.filter(
                group__enrollments__student=student,
                group__enrollments__status="active",
            )
        elif request.membership.role == Membership.Role.STUDENT:
            queryset = queryset.none()
        elif request.membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(teacher=request.membership)
        return get_object_or_404(queryset)

    @extend_schema(responses=AttendanceSerializer(many=True))
    def get(self, request, lesson_id):
        lesson = self.get_lesson(request, lesson_id)
        marks = lesson.attendance.all()
        student = linked_student(request)
        if student:
            # A student sees only their own mark, never classmates'.
            marks = marks.filter(student=student)
        return Response(AttendanceSerializer(marks, many=True).data)

    @extend_schema(request=AttendanceBatchSerializer, responses=AttendanceSerializer(many=True))
    def put(self, request, lesson_id):
        if request.membership.role == Membership.Role.STUDENT:
            return Response({"detail": "Students cannot mark attendance."}, status=403)
        lesson = self.get_lesson(request, lesson_id)
        serializer = AttendanceBatchSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        saved = save_attendance_batch(
            lesson=lesson,
            entries=serializer.validated_data["entries"],
            actor=request.user,
            request=request,
        )
        return Response(AttendanceSerializer(saved, many=True).data)


class AttendanceViewSet(TenantReadOnlyModelViewSet):
    """Attendance marks across lessons: a student sees only their own history."""

    queryset = Attendance.objects.select_related("lesson", "lesson__group", "lesson__group__course")
    serializer_class = AttendanceHistorySerializer
    allowed_roles = LessonAttendanceView.allowed_roles
    # lesson__in lets a screen fetch the marks of many lessons in one request
    # (?lesson__in=<id>,<id>…) instead of one /lessons/<id>/attendance call per lesson.
    filterset_fields = {
        "lesson": ["exact", "in"],
        "student": ["exact"],
        "status": ["exact"],
        "lesson__group": ["exact"],
    }
    ordering_fields = ["lesson__starts_at", "created_at"]
    ordering = ["-lesson__starts_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        student = linked_student(self.request)
        if student:
            return queryset.filter(student=student)
        membership = self.request.membership
        if membership.role == Membership.Role.STUDENT:
            return queryset.none()
        if membership.role == Membership.Role.TEACHER:
            return queryset.filter(lesson__teacher=membership)
        return queryset
