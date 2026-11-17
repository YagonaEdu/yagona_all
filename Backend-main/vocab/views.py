from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from core.viewsets import TenantModelViewSet
from students.services import active_group_ids, linked_student
from tenants.models import Membership

from . import services
from .models import VocabAttempt, VocabExam, VocabList, VocabWord
from .serializers import (
    AddToPracticeSerializer,
    AnswerInputSerializer,
    AttemptSerializer,
    ExamResultRowSerializer,
    ImportResultSerializer,
    ImportSerializer,
    PracticeQueueSerializer,
    QuestionSerializer,
    ReviewInputSerializer,
    ReviewResultSerializer,
    VocabExamSerializer,
    VocabListSerializer,
    VocabWordSerializer,
)

Role = Membership.Role
STAFF = [Role.OWNER, Role.ADMIN, Role.TEACHER]
MEMBERS = [*STAFF, Role.STUDENT]
STUDENT_ONLY = [Role.STUDENT]
Attempt = VocabAttempt.Status


class VocabListViewSet(TenantModelViewSet):
    queryset = VocabList.objects.all()
    serializer_class = VocabListSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    allowed_roles = MEMBERS
    role_permissions = {
        "create": STAFF,
        "update": STAFF,
        "partial_update": STAFF,
        "destroy": STAFF,
        "import_words": STAFF,
        "word_detail": STAFF,
    }
    filterset_fields = ["course", "group", "is_published"]
    search_fields = ["title", "level"]
    ordering_fields = ["created_at", "title"]

    def get_queryset(self):
        request = self.request
        queryset = (
            super()
            .get_queryset()
            .select_related("group", "course")
            .annotate(word_count=Count("words", distinct=True))
            # Explicit: Meta.ordering is ignored once counters add a GROUP BY.
            .order_by("-created_at", "id")
        )
        membership = request.membership
        if membership.role == Role.STUDENT:
            student = linked_student(request)
            if student is None:
                return queryset.none()
            return queryset.filter(services.student_lists_q(student)).annotate(
                learned_count=Count(
                    "words__progress",
                    filter=Q(
                        words__progress__student=student,
                        words__progress__box__gte=services.LEARNED_BOX,
                    ),
                    distinct=True,
                )
            )
        if membership.role == Role.TEACHER:
            queryset = queryset.filter(services.teacher_lists_q(membership))
        return queryset

    def perform_create(self, serializer):
        services.ensure_teacher_group(
            self.request.membership, serializer.validated_data.get("group")
        )
        serializer.save(tenant=self.request.tenant, created_by=self.request.user)

    def perform_update(self, serializer):
        services.ensure_can_edit_list(self.request.membership, serializer.instance)
        services.ensure_teacher_group(
            self.request.membership, serializer.validated_data.get("group")
        )
        serializer.save()

    def perform_destroy(self, instance):
        services.ensure_can_edit_list(self.request.membership, instance)
        if instance.exams.exists():
            raise ValidationError({"detail": "По словарю есть экзамены — сначала удалите их."})
        instance.delete()

    def _editable_list(self):
        vocab_list = self.get_object()
        services.ensure_can_edit_list(self.request.membership, vocab_list)
        return vocab_list

    @extend_schema(
        methods=["GET"],
        responses=VocabWordSerializer(many=True),
        parameters=[OpenApiParameter("search", str)],
    )
    @extend_schema(methods=["POST"], request=VocabWordSerializer, responses=VocabWordSerializer)
    @action(detail=True, methods=["get", "post"])
    def words(self, request, pk=None):
        if request.method == "GET":
            words = self.get_object().words.all()
            search = request.query_params.get("search", "").strip()
            if search:
                words = words.filter(Q(term__icontains=search) | Q(translation__icontains=search))
            return Response(VocabWordSerializer(words, many=True).data)
        if request.membership.role not in STAFF:
            return Response(status=status.HTTP_403_FORBIDDEN)
        vocab_list = self._editable_list()
        serializer = VocabWordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.validated_data.get("order") or vocab_list.words.count() + 1
        word = serializer.save(tenant=vocab_list.tenant, list=vocab_list, order=order)
        return Response(VocabWordSerializer(word).data, status=status.HTTP_201_CREATED)

    @extend_schema(methods=["PATCH"], request=VocabWordSerializer, responses=VocabWordSerializer)
    @extend_schema(methods=["DELETE"], request=None, responses={204: None})
    @action(
        detail=True,
        methods=["patch", "delete"],
        url_path=r"words/(?P<word_id>[0-9a-f-]+)",
    )
    def word_detail(self, request, pk=None, word_id=None):
        vocab_list = self._editable_list()
        word = get_object_or_404(VocabWord, list=vocab_list, id=word_id)
        if request.method == "DELETE":
            word.delete()
            return Response(status=status.HTTP_204_NO_CONTENT)
        serializer = VocabWordSerializer(word, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        return Response(VocabWordSerializer(serializer.save()).data)

    @extend_schema(request=ImportSerializer, responses=ImportResultSerializer)
    @action(detail=True, methods=["post"], url_path="import")
    def import_words(self, request, pk=None):
        vocab_list = self._editable_list()
        payload = ImportSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        upload = payload.validated_data.get("file")
        text = services.decode_upload(upload) if upload else payload.validated_data.get("text")
        if not text:
            raise ValidationError({"file": "Загрузите CSV-файл или вставьте текст."})
        return Response(services.import_words(vocab_list=vocab_list, text=text))


class VocabExamViewSet(TenantModelViewSet):
    queryset = VocabExam.objects.all()
    serializer_class = VocabExamSerializer
    allowed_roles = MEMBERS
    role_permissions = {
        "create": STAFF,
        "update": STAFF,
        "partial_update": STAFF,
        "destroy": STAFF,
        "results": STAFF,
        "start": STUDENT_ONLY,
    }
    filterset_fields = ["group", "list", "is_published"]
    ordering_fields = ["opens_at", "closes_at", "created_at"]

    def get_queryset(self):
        request = self.request
        queryset = (
            super()
            .get_queryset()
            .select_related("list", "group", "group__course", "tenant")
            .annotate(word_count=Count("list__words", distinct=True))
            # Explicit: Meta.ordering is ignored once counters add a GROUP BY.
            .order_by("-created_at", "id")
        )
        membership = request.membership
        if membership.role == Role.STUDENT:
            student = linked_student(request)
            if student is None:
                return queryset.none()
            services.expire_stale(student=student)
            mine = VocabAttempt.objects.filter(student=student)
            return queryset.filter(
                is_published=True, group_id__in=list(active_group_ids(student))
            ).prefetch_related(Prefetch("attempts", queryset=mine, to_attr="mine"))
        if membership.role == Role.TEACHER:
            queryset = queryset.filter(group__teacher=membership)
        return queryset

    def _check_ready(self, exam):
        if exam.is_published:
            services.validate_exam_ready(exam)

    def perform_create(self, serializer):
        services.ensure_teacher_group(self.request.membership, serializer.validated_data["group"])
        exam = serializer.save(tenant=self.request.tenant, created_by=self.request.user)
        self._check_ready(exam)
        services.record_exam_created(exam, self.request.user, self.request)
        services.notify_exam_opened(exam)

    def perform_update(self, serializer):
        services.ensure_teacher_group(
            self.request.membership, serializer.validated_data.get("group")
        )
        exam = serializer.save()
        self._check_ready(exam)
        services.notify_exam_opened(exam)

    def perform_destroy(self, instance):
        if instance.attempts.exists():
            raise ValidationError(
                {"detail": "Есть попытки учеников — снимите экзамен с публикации."}
            )
        instance.delete()

    @extend_schema(request=None, responses=AttemptSerializer)
    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        exam = self.get_object()
        attempt = services.start_attempt(exam=exam, student=linked_student(request))
        attempt = VocabAttempt.objects.select_related("exam", "student").get(pk=attempt.pk)
        return Response(
            AttemptSerializer(attempt, context={"request": request, "detail": True}).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(responses=ExamResultRowSerializer(many=True))
    @action(detail=True, methods=["get"])
    def results(self, request, pk=None):
        exam = self.get_object()
        services.expire_stale(exam=exam)
        attempts = {}
        for row in exam.attempts.order_by("started_at"):
            attempts.setdefault(row.student_id, []).append(row)
        students = {item.id: item for item in services.exam_students(exam)}
        # Keep results of students who have since left the group.
        for student_id in attempts:
            if student_id not in students:
                students[student_id] = attempts[student_id][0].student
        rows = []
        for student in sorted(students.values(), key=lambda item: item.full_name):
            mine = attempts.get(student.id, [])
            done = [row for row in mine if row.status != Attempt.IN_PROGRESS]
            best = max(done, key=lambda row: row.score_percent or 0, default=None)
            rows.append(
                {
                    "student": student.id,
                    "student_name": student.full_name,
                    "status": "done" if done else ("in_progress" if mine else "not_started"),
                    "attempts_used": len(done),
                    "best_score": best.score_percent if best else None,
                    "passed": best.score_percent >= exam.pass_score if best else None,
                    "last_finished_at": max((row.finished_at for row in done), default=None),
                    "best_attempt": best.id if best else None,
                }
            )
        return Response(rows)


@extend_schema(
    parameters=[OpenApiParameter("mine", bool, description="Only the requesting student's.")]
)
class VocabAttemptViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, GenericViewSet):
    queryset = VocabAttempt.objects.all()
    serializer_class = AttemptSerializer
    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = MEMBERS
    role_permissions = {"answer": STUDENT_ONLY, "finish": STUDENT_ONLY}
    filterset_fields = ["exam", "status", "student"]
    ordering_fields = ["started_at", "score_percent"]

    def get_queryset(self):
        request = self.request
        queryset = VocabAttempt.objects.filter(tenant=request.tenant).select_related(
            "exam", "student"
        )
        membership = request.membership
        if membership.role == Role.STUDENT:
            student = linked_student(request)
            return queryset.filter(student=student) if student else queryset.none()
        if membership.role == Role.TEACHER:
            queryset = queryset.filter(exam__group__teacher=membership)
        return queryset

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["detail"] = self.action != "list"
        return context

    def retrieve(self, request, *args, **kwargs):
        attempt = self.get_object()
        if services.expire_if_needed(attempt):
            attempt.refresh_from_db()
        return Response(self.get_serializer(attempt).data)

    @extend_schema(request=AnswerInputSerializer, responses=QuestionSerializer)
    @action(detail=True, methods=["put"], url_path=r"answers/(?P<answer_id>[0-9a-f-]+)")
    def answer(self, request, pk=None, answer_id=None):
        payload = AnswerInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        answer = services.save_answer(
            attempt=self.get_object(),
            answer_id=answer_id,
            given=payload.validated_data["given_answer"],
        )
        return Response(QuestionSerializer(answer).data)

    @extend_schema(request=None, responses=AttemptSerializer)
    @action(detail=True, methods=["post"])
    def finish(self, request, pk=None):
        attempt = self.get_object()
        if not services.expire_if_needed(attempt):
            services.finish_attempt(attempt=attempt, actor=request.user, request=request)
        attempt.refresh_from_db()
        return Response(self.get_serializer(attempt).data)


class PracticeAccessMixin:
    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = STUDENT_ONLY

    def student(self, request):
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Профиль ученика не найден."})
        return student


class PracticeView(PracticeAccessMixin, APIView):
    @extend_schema(
        parameters=[OpenApiParameter("list", OpenApiTypes.UUID)],
        responses=PracticeQueueSerializer,
    )
    def get(self, request):
        student = self.student(request)
        list_id = request.query_params.get("list") or None
        due_count, cards, boxes = services.practice_queue(student, list_id)
        exercises = services.practice_exercises(student, cards, boxes)
        return Response(
            PracticeQueueSerializer(
                {"due_count": due_count, "cards": cards},
                context={"boxes": boxes, "exercises": exercises},
            ).data
        )


class PracticeReviewView(PracticeAccessMixin, APIView):
    @extend_schema(request=ReviewInputSerializer, responses=ReviewResultSerializer)
    def post(self, request):
        student = self.student(request)
        payload = ReviewInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        word = get_object_or_404(
            services.practice_words(student), id=payload.validated_data["word_id"]
        )
        progress = services.review_word(
            student=student, word=word, known=payload.validated_data["known"]
        )
        return Response(ReviewResultSerializer(progress).data)


class PracticeAddView(PracticeAccessMixin, APIView):
    @extend_schema(request=AddToPracticeSerializer, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        student = self.student(request)
        payload = AddToPracticeSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        words = list(
            services.practice_words(student).filter(id__in=payload.validated_data["word_ids"])
        )
        added = services.add_to_practice(student=student, words=words)
        return Response({"added": added})
