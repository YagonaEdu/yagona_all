from django.db.models import Count, IntegerField, OuterRef, Prefetch, Q, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet

from academics.models import Enrollment
from audit.models import record_audit
from core.viewsets import TenantModelViewSet
from students.services import linked_student
from tenants.models import Membership

from . import services
from .models import Homework, HomeworkAttachment, HomeworkSubmission
from .serializers import (
    AttachmentCreateSerializer,
    DraftSerializer,
    GradeSerializer,
    HomeworkAttachmentSerializer,
    HomeworkSerializer,
    HomeworkSubmissionSerializer,
    ReturnSerializer,
    SubmissionFileSerializer,
    SubmissionFileUploadSerializer,
    TeacherSubmissionRowSerializer,
)

Role = Membership.Role
STAFF = [Role.OWNER, Role.ADMIN, Role.TEACHER]
MEMBERS = [*STAFF, Role.STUDENT]
STUDENT_ONLY = [Role.STUDENT]
Status = HomeworkSubmission.Status


def _is_student(request):
    return request.membership.role == Role.STUDENT


def _student_group_ids(request, student):
    return Enrollment.objects.filter(
        tenant=request.tenant, student=student, status=Enrollment.Status.ACTIVE
    ).values("group_id")


def _with_counters(queryset):
    active = (
        Enrollment.objects.filter(group=OuterRef("group"), status=Enrollment.Status.ACTIVE)
        .values("group")
        .annotate(total=Count("id"))
        .values("total")
    )
    return queryset.annotate(
        total_students=Coalesce(Subquery(active, output_field=IntegerField()), Value(0)),
        submitted_count=Count(
            "submissions",
            filter=Q(submissions__status__in=[Status.SUBMITTED, Status.LATE]),
            distinct=True,
        ),
        graded_count=Count(
            "submissions", filter=Q(submissions__status=Status.GRADED), distinct=True
        ),
        returned_count=Count(
            "submissions", filter=Q(submissions__status=Status.RETURNED), distinct=True
        ),
    )


class HomeworkViewSet(TenantModelViewSet):
    queryset = Homework.objects.all()
    serializer_class = HomeworkSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    allowed_roles = MEMBERS
    role_permissions = {
        "create": STAFF,
        "update": STAFF,
        "partial_update": STAFF,
        "destroy": STAFF,
        "attachments": STAFF,
        "delete_attachment": STAFF,
        "submissions": STAFF,
        "remind": STAFF,
        "my_submission": STUDENT_ONLY,
    }
    filterset_fields = ["group", "lesson", "is_published"]
    search_fields = ["title", "description"]
    ordering_fields = ["due_at", "created_at", "title"]

    def get_queryset(self):
        request = self.request
        queryset = (
            super()
            .get_queryset()
            .select_related("group", "group__course", "lesson")
            .prefetch_related("attachments")
            # Explicit: Meta.ordering is ignored once counters add a GROUP BY.
            .order_by("-created_at", "id")
        )
        membership = request.membership
        if membership.role == Role.STUDENT:
            student = linked_student(request)
            if student is None:
                return queryset.none()
            mine = HomeworkSubmission.objects.filter(student=student).prefetch_related("files")
            return queryset.filter(
                is_published=True, group_id__in=_student_group_ids(request, student)
            ).prefetch_related(Prefetch("submissions", queryset=mine, to_attr="mine"))
        if membership.role == Role.TEACHER:
            queryset = queryset.filter(group__teacher=membership)
        return _with_counters(queryset)

    def perform_create(self, serializer):
        services.ensure_teacher_group(self.request.membership, serializer.validated_data["group"])
        homework = serializer.save(tenant=self.request.tenant, created_by=self.request.user)
        record_audit(
            tenant=homework.tenant,
            actor=self.request.user,
            action="homework.create",
            instance=homework,
            changes={"title": homework.title, "group": str(homework.group_id)},
            request=self.request,
        )
        services.mark_published(homework=homework, actor=self.request.user)

    def perform_update(self, serializer):
        instance = serializer.instance
        group = serializer.validated_data.get("group", instance.group)
        services.ensure_teacher_group(self.request.membership, group)
        if group.id != instance.group_id and instance.submissions.exists():
            raise ValidationError({"group": "Нельзя сменить группу: уже есть работы учеников."})
        homework = serializer.save()
        services.mark_published(homework=homework, actor=self.request.user)

    def perform_destroy(self, instance):
        if instance.submissions.exclude(status=Status.DRAFT).exists():
            raise ValidationError(
                {"detail": "Есть сданные работы — снимите задание с публикации вместо удаления."}
            )
        instance.delete()

    def _reload(self, pk):
        return self.get_queryset().get(pk=pk)

    @extend_schema(request=AttachmentCreateSerializer, responses=HomeworkAttachmentSerializer)
    @action(detail=True, methods=["post"])
    def attachments(self, request, pk=None):
        homework = self.get_object()
        payload = AttachmentCreateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        item = services.add_attachment(
            homework=homework,
            uploaded=payload.validated_data.get("file"),
            url=payload.validated_data.get("url", ""),
            title=payload.validated_data.get("title", ""),
        )
        return Response(
            HomeworkAttachmentSerializer(item, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(request=None, responses={204: None})
    @action(
        detail=True,
        methods=["delete"],
        url_path=r"attachments/(?P<attachment_id>[0-9a-f-]+)",
    )
    def delete_attachment(self, request, pk=None, attachment_id=None):
        homework = self.get_object()
        item = get_object_or_404(HomeworkAttachment, homework=homework, id=attachment_id)
        if item.file:
            item.file.delete(save=False)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(responses=TeacherSubmissionRowSerializer(many=True))
    @action(detail=True, methods=["get"])
    def submissions(self, request, pk=None):
        homework = self.get_object()
        handed_in = {
            row.student_id: row
            for row in homework.submissions.exclude(status=Status.DRAFT).prefetch_related("files")
        }
        rows = []
        for student in services.active_group_students(homework).order_by("full_name"):
            row = handed_in.pop(student.id, None)
            rows.append(self._row(student, row, request))
        # Work from students who have since left the group stays reviewable.
        for row in handed_in.values():
            rows.append(self._row(row.student, row, request))
        return Response(rows)

    @staticmethod
    def _row(student, row, request):
        if row is None:
            return {
                "id": None,
                "student": student.id,
                "student_name": student.full_name,
                "status": "missing",
                "text": "",
                "link": "",
                "files": [],
                "submitted_at": None,
                "attempt": 0,
                "score": None,
                "feedback": "",
                "graded_at": None,
            }
        return {
            "id": row.id,
            "student": student.id,
            "student_name": student.full_name,
            "status": row.status,
            "text": row.text,
            "link": row.link,
            "files": SubmissionFileSerializer(
                row.files.all(), many=True, context={"request": request}
            ).data,
            "submitted_at": row.submitted_at,
            "attempt": row.attempt,
            "score": row.score,
            "feedback": row.feedback,
            "graded_at": row.graded_at,
        }

    @extend_schema(
        request=None,
        responses=inline_serializer("HomeworkRemind", {"sent": serializers.IntegerField()}),
    )
    @action(detail=True, methods=["post"])
    def remind(self, request, pk=None):
        sent = services.remind_missing(homework=self.get_object(), actor=request.user)
        return Response({"sent": sent})

    @extend_schema(request=DraftSerializer, responses=HomeworkSubmissionSerializer)
    @action(detail=True, methods=["put"], url_path="my-submission")
    def my_submission(self, request, pk=None):
        homework = self.get_object()
        student = linked_student(request)
        payload = DraftSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        submission = services.save_draft(
            homework=homework,
            student=student,
            text=payload.validated_data.get("text"),
            link=payload.validated_data.get("link"),
        )
        return Response(HomeworkSubmissionSerializer(submission, context={"request": request}).data)


@extend_schema(
    parameters=[
        OpenApiParameter("mine", bool, description="Only the requesting student's work."),
    ]
)
class HomeworkSubmissionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, GenericViewSet):
    queryset = HomeworkSubmission.objects.all()
    serializer_class = HomeworkSubmissionSerializer
    permission_classes = TenantModelViewSet.permission_classes
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    allowed_roles = MEMBERS
    role_permissions = {
        "files": STUDENT_ONLY,
        "delete_file": STUDENT_ONLY,
        "submit": STUDENT_ONLY,
        "grade": STAFF,
        "return_work": STAFF,
    }
    filterset_fields = ["homework", "status", "student"]
    ordering_fields = ["submitted_at", "updated_at"]

    def get_queryset(self):
        request = self.request
        queryset = (
            HomeworkSubmission.objects.filter(tenant=request.tenant)
            .select_related("student", "homework", "homework__group")
            .prefetch_related("files")
        )
        membership = request.membership
        if membership.role == Role.STUDENT:
            student = linked_student(request)
            if student is None:
                return queryset.none()
            return queryset.filter(student=student, homework__is_published=True)
        # Staff never see a student's unfinished draft.
        queryset = queryset.exclude(status=Status.DRAFT)
        if membership.role == Role.TEACHER:
            queryset = queryset.filter(homework__group__teacher=membership)
        return queryset

    def _respond(self, submission):
        submission.refresh_from_db()
        return Response(
            HomeworkSubmissionSerializer(submission, context={"request": self.request}).data
        )

    @extend_schema(request=SubmissionFileUploadSerializer, responses=SubmissionFileSerializer)
    @action(detail=True, methods=["post"])
    def files(self, request, pk=None):
        submission = self.get_object()
        upload = request.FILES.get("file")
        if upload is None:
            raise ValidationError({"file": "Прикрепите файл."})
        item = services.add_submission_file(submission=submission, uploaded=upload)
        return Response(
            SubmissionFileSerializer(item, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=["delete"], url_path=r"files/(?P<file_id>[0-9a-f-]+)")
    def delete_file(self, request, pk=None, file_id=None):
        services.remove_submission_file(submission=self.get_object(), file_id=file_id)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(request=None, responses=HomeworkSubmissionSerializer)
    @action(detail=True, methods=["post"])
    def submit(self, request, pk=None):
        submission = services.submit(submission=self.get_object())
        return self._respond(submission)

    @extend_schema(request=GradeSerializer, responses=HomeworkSubmissionSerializer)
    @action(detail=True, methods=["post"])
    def grade(self, request, pk=None):
        payload = GradeSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        submission = services.grade(
            submission=self.get_object(),
            score=payload.validated_data.get("score"),
            feedback=payload.validated_data.get("feedback", ""),
            actor=request.user,
            request=request,
        )
        return self._respond(submission)

    @extend_schema(request=ReturnSerializer, responses=HomeworkSubmissionSerializer)
    @action(detail=True, methods=["post"], url_path="return", url_name="return")
    def return_work(self, request, pk=None):
        payload = ReturnSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        submission = services.return_for_rework(
            submission=self.get_object(),
            feedback=payload.validated_data["feedback"],
            actor=request.user,
            request=request,
        )
        return self._respond(submission)
