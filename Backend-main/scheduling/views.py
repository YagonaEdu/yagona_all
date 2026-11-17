from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from core.viewsets import TenantModelViewSet
from students.services import linked_student
from tenants.models import Membership

from .models import Lesson, ScheduleRule
from .serializers import LessonSerializer, ScheduleRuleSerializer
from .services import generate_rule_lessons, save_lesson

WRITE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]

# Reception books trial lessons as ordinary group lessons whose topic starts with this marker
# and holds the guest's name and phone (frontend resepshen_yagona/utils.js, TRIAL_TOPIC_PREFIX).
TRIAL_TOPIC_MARKER = "ПРОБНЫЙ"
TEACHER_READ_ROLES = [*WRITE_ROLES, Membership.Role.TEACHER]


class ScheduleRuleViewSet(TenantModelViewSet):
    queryset = ScheduleRule.objects.select_related("group", "teacher", "room")
    serializer_class = ScheduleRuleSerializer
    filterset_fields = ["group", "teacher", "room", "weekday", "is_active"]
    allowed_roles = TEACHER_READ_ROLES
    role_permissions = {
        action: WRITE_ROLES
        for action in ["create", "update", "partial_update", "destroy", "generate"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        if membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(teacher=membership)
        return queryset

    @action(detail=True, methods=["post"])
    def generate(self, request, pk=None):
        lessons = generate_rule_lessons(rule=self.get_object(), actor=request.user, request=request)
        return Response(LessonSerializer(lessons, many=True).data, status=status.HTTP_201_CREATED)


class LessonViewSet(TenantModelViewSet):
    queryset = Lesson.objects.select_related(
        "group", "group__course", "teacher", "teacher__user", "room", "schedule_rule"
    )
    serializer_class = LessonSerializer
    filterset_fields = ["group", "teacher", "room", "status"]
    search_fields = ["topic", "group__name"]
    ordering_fields = ["starts_at", "ends_at", "created_at"]
    role_permissions = {
        action: WRITE_ROLES for action in ["create", "update", "partial_update", "destroy"]
    }

    def get_queryset(self):
        queryset = super().get_queryset()
        membership = getattr(self.request, "membership", None)
        student = linked_student(self.request)
        if student:
            # Falls through to the date filters below: the cabinet asks for one week at a time.
            # Trial lessons carry another person's name and phone: never shown to students.
            queryset = (
                queryset.filter(
                    group__enrollments__student=student,
                    group__enrollments__status="active",
                )
                .exclude(topic__istartswith=TRIAL_TOPIC_MARKER)
                .distinct()
            )
        elif membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        elif membership and membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(teacher=membership)

        starts_from = self.request.query_params.get("starts_at_from")
        starts_to = self.request.query_params.get("starts_at_to")
        if starts_from:
            queryset = queryset.filter(starts_at__gte=starts_from)
        if starts_to:
            queryset = queryset.filter(starts_at__lte=starts_to)
        return queryset

    def perform_create(self, serializer):
        lesson = save_lesson(
            tenant=self.request.tenant,
            actor=self.request.user,
            request=self.request,
            **serializer.validated_data,
        )
        serializer.instance = lesson

    def perform_update(self, serializer):
        lesson = save_lesson(
            tenant=self.request.tenant,
            actor=self.request.user,
            request=self.request,
            instance=self.get_object(),
            **serializer.validated_data,
        )
        serializer.instance = lesson

    def perform_destroy(self, instance):
        instance.status = Lesson.Status.CANCELLED
        instance.save(update_fields=["status", "updated_at"])
