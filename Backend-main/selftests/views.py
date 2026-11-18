from django.db.models import Count, Q
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet

from academics.models import Enrollment
from ai.views import AIThrottle
from core.viewsets import TenantModelViewSet
from students.services import linked_student
from tenants.models import Membership

from . import services
from .models import SelfTest
from .serializers import (
    SelfTestAnswerSerializer,
    SelfTestCreateSerializer,
    SelfTestDetailSerializer,
    SelfTestQuestionSerializer,
    SelfTestSerializer,
)

Role = Membership.Role
STUDENT_ONLY = [Role.STUDENT]
MEMBERS = [Role.OWNER, Role.ADMIN, Role.TEACHER, Role.STUDENT]


@extend_schema(parameters=[OpenApiParameter("student", str, description="Only this student's.")])
class SelfTestViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, GenericViewSet):
    """A student's own practice tests; teachers see those of their groups' students."""

    queryset = SelfTest.objects.all()
    serializer_class = SelfTestSerializer
    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = MEMBERS
    role_permissions = {
        "create": STUDENT_ONLY,
        "answer": STUDENT_ONLY,
        "finish": STUDENT_ONLY,
        "sources": STUDENT_ONLY,
    }
    filterset_fields = ["student", "status", "source", "kind"]
    ordering_fields = ["created_at", "score_percent"]

    def get_throttles(self):
        # Writing a test may call the AI; answers are bounded by the questions written.
        return [AIThrottle()] if self.action == "create" else super().get_throttles()

    def get_serializer_class(self):
        if self.action == "list":
            return SelfTestSerializer
        return SelfTestDetailSerializer

    def get_queryset(self):
        request = self.request
        queryset = (
            SelfTest.objects.filter(tenant=request.tenant)
            .select_related("student")
            .annotate(answered=Count("questions", filter=Q(questions__answered_at__isnull=False)))
            .order_by("-created_at")
        )
        if self.action != "list":
            queryset = queryset.prefetch_related("questions")
        role = request.membership.role
        if role == Role.STUDENT:
            student = linked_student(request)
            return queryset.filter(student=student) if student else queryset.none()
        if role == Role.TEACHER:
            taught = Enrollment.objects.filter(
                tenant=request.tenant,
                group__teacher=request.membership,
                status=Enrollment.Status.ACTIVE,
            ).values("student_id")
            return queryset.filter(student_id__in=taught)
        return queryset

    def _student(self, request):
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Профиль ученика не найден."})
        return student

    @extend_schema(request=SelfTestCreateSerializer, responses=SelfTestDetailSerializer)
    def create(self, request):
        payload = SelfTestCreateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        test = services.create_test(
            request=request,
            student=self._student(request),
            source=data["source"],
            source_id=data["source_id"],
            kind=data["kind"],
            count=data["count"],
            language=services.language_for(request, data.get("language")),
        )
        test = self.get_queryset().get(pk=test.pk)
        return Response(SelfTestDetailSerializer(test).data, status=status.HTTP_201_CREATED)

    @extend_schema(
        responses=inline_serializer(
            "SelfTestSources",
            fields={
                "vocab_lists": serializers.ListField(child=serializers.DictField()),
                "materials": serializers.ListField(child=serializers.DictField()),
                "counts": serializers.ListField(child=serializers.IntegerField()),
            },
        )
    )
    @action(detail=False, methods=["get"])
    def sources(self, request):
        """What a student can build a test from: vocabulary lists and teaching materials."""
        student = self._student(request)
        lists = [
            {"id": str(item.id), "title": item.title, "word_count": item.word_count}
            for item in services.vocab_sources(student)
        ]
        materials = [
            {
                "id": str(item.id),
                "title": item.title,
                "topic": item.topic,
                "course_name": item.course.name if item.course else "",
                "material_type": item.material_type,
            }
            for item in services.material_sources(request)
            if services.material_usable(item)
        ]
        return Response({"vocab_lists": lists, "materials": materials, "counts": services.COUNTS})

    @extend_schema(request=SelfTestAnswerSerializer, responses=SelfTestQuestionSerializer)
    @action(detail=True, methods=["put"], url_path=r"answers/(?P<question_id>[0-9a-f-]+)")
    def answer(self, request, pk=None, question_id=None):
        payload = SelfTestAnswerSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        question = services.answer_question(
            request=request,
            test=self.get_object(),
            question_id=question_id,
            given=payload.validated_data["given_answer"],
            language=services.language_for(request, payload.validated_data.get("language")),
        )
        return Response(SelfTestQuestionSerializer(question).data)

    @extend_schema(request=None, responses=SelfTestDetailSerializer)
    @action(detail=True, methods=["post"])
    def finish(self, request, pk=None):
        services.finish_test(self.get_object())
        test = self.get_queryset().get(pk=pk)
        return Response(SelfTestDetailSerializer(test).data)
