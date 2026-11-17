import json
from decimal import Decimal

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from academics.models import Group
from core.viewsets import TenantModelViewSet
from homework import services as homework_services
from homework.models import HomeworkSubmission
from students.models import Student
from students.services import linked_student
from tenants.models import Membership
from vocab import services as vocab_services

from . import (
    attachments,
    digest,
    generator,
    notebook,
    parent_report,
    risk,
    service,
    tutor,
    vocab_check,
)
from .models import NotebookCheck, TutorChat
from .parsing import clean_str
from .serializers import (
    NotebookCheckCreateSerializer,
    NotebookCheckSerializer,
    NotebookReviewSerializer,
    WeakTopicsSerializer,
)

Role = Membership.Role
STAFF = [Role.OWNER, Role.ADMIN, Role.TEACHER]
CHECKERS = [*STAFF, Role.STUDENT]


class AIThrottle(UserRateThrottle):
    """30 AI calls a minute per user (settings: DEFAULT_THROTTLE_RATES["ai"])."""

    scope = "ai"


class AIView(APIView):
    permission_classes = TenantModelViewSet.permission_classes


class AIStatusView(AIView):
    @extend_schema(
        responses=inline_serializer(
            "AIStatus",
            fields={
                "provider": serializers.CharField(),
                "model": serializers.CharField(),
                "demo": serializers.BooleanField(),
            },
        )
    )
    def get(self, request):
        return Response(service.status())


# --- who may see whom ------------------------------------------------------------------------


def _member(request):
    membership = request.membership
    return membership if isinstance(membership, Membership) else None


def visible_students(request):
    """Students the requester may check: a student only themself, a teacher their groups."""
    queryset = Student.objects.filter(tenant=request.tenant)
    role = request.membership.role
    if role == Role.STUDENT:
        student = linked_student(request)
        return queryset.filter(id=student.id) if student else queryset.none()
    if role == Role.TEACHER:
        return queryset.filter(
            enrollments__group__teacher=request.membership,
            enrollments__status="active",
        ).distinct()
    return queryset


def visible_submissions(request):
    queryset = HomeworkSubmission.objects.filter(tenant=request.tenant).select_related(
        "homework", "student"
    )
    role = request.membership.role
    if role == Role.STUDENT:
        student = linked_student(request)
        return queryset.filter(student=student) if student else queryset.none()
    queryset = queryset.exclude(status=HomeworkSubmission.Status.DRAFT)
    if role == Role.TEACHER:
        queryset = queryset.filter(homework__group__teacher=request.membership)
    return queryset


def _default_language(request):
    language = (getattr(request.tenant, "language", "") or "").lower()[:2]
    return language if language in notebook.LANGUAGES else "uz"


# --- notebook checks -------------------------------------------------------------------------


@extend_schema(
    parameters=[OpenApiParameter("student", str, description="Only this student's checks.")]
)
class NotebookCheckViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, GenericViewSet):
    queryset = NotebookCheck.objects.all()
    serializer_class = NotebookCheckSerializer
    permission_classes = TenantModelViewSet.permission_classes
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    allowed_roles = CHECKERS
    role_permissions = {"review": STAFF}

    def get_throttles(self):
        return [AIThrottle()] if self.action == "create" else super().get_throttles()

    def get_queryset(self):
        request = self.request
        queryset = NotebookCheck.objects.filter(tenant=request.tenant).select_related(
            "student",
            "created_by__user",
            "reviewed_by__user",
            "homework_submission__homework",
            "group",
        )
        role = request.membership.role
        if role == Role.STUDENT:
            student = linked_student(request)
            queryset = queryset.filter(student=student) if student else queryset.none()
        elif role == Role.TEACHER:
            queryset = queryset.filter(
                Q(created_by=request.membership)
                | Q(student__in=visible_students(request).values("id"))
            )
        student_id = request.query_params.get("student")
        if student_id:
            queryset = queryset.filter(student_id=student_id)
        return queryset

    @extend_schema(request=NotebookCheckCreateSerializer, responses={201: NotebookCheckSerializer})
    def create(self, request):
        payload = NotebookCheckCreateSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        role = request.membership.role

        submission = None
        if data.get("homework_submission"):
            submission = get_object_or_404(
                visible_submissions(request), id=data["homework_submission"]
            )

        student = None
        if role == Role.STUDENT:
            student = linked_student(request)
            if student is None:
                raise ValidationError({"detail": "Profil topilmadi."})
        elif data.get("student"):
            student = get_object_or_404(visible_students(request), id=data["student"])
        if submission is not None:
            if student is not None and student.id != submission.student_id:
                raise ValidationError({"student": "Bu ish boshqa o‘quvchiniki."})
            student = submission.student
        if (
            role == Role.STUDENT
            and data.get("student")
            and data["student"] != getattr(student, "id", None)
        ):
            raise ValidationError({"student": "Faqat o‘z ishingizni tekshira olasiz."})

        upload = request.FILES.get("image")
        if upload is not None:
            image = notebook.read_image(upload)
        elif submission is not None:
            image = notebook.submission_image(submission)
            if image is None:
                raise ValidationError({"image": "Ishda rasm yo‘q. Daftar suratini yuklang."})
        else:
            raise ValidationError({"image": "Daftar suratini yuklang."})

        group = self._group(request, data, submission, student)

        max_score = data["max_score"]
        step = 0.5
        task = data["task"]
        if submission is not None:
            homework = submission.homework
            if homework.max_score:
                max_score, step = Decimal(homework.max_score), 1
            if not task.strip():
                task = "\n".join(filter(None, [homework.title, homework.description]))
        language = data.get("language") or _default_language(request)

        prompt, system = notebook.build_prompt(
            task=task,
            answer_key=data["answer_key"],
            max_score=max_score,
            language=language,
            step=step,
        )
        result = service.run(
            request,
            "notebook_check",
            prompt,
            system,
            [image],
            demo=lambda: notebook.demo_answer(language, max_score, step),
            cache_answer=True,
        )
        normalized = notebook.normalize(result.data, max_score=max_score, step=step)
        with transaction.atomic():
            check = NotebookCheck.objects.create(
                tenant=request.tenant,
                created_by=_member(request),
                student=student,
                homework_submission=submission,
                group=group,
                task=task[:4000],
                answer_key=data["answer_key"],
                max_score=max_score,
                language=language,
                result=normalized,
                ai_score=notebook.to_decimal(normalized["score"]),
                topic=normalized["topic"][:120],
                is_demo=result.demo,
            )
            notebook.save_mistakes(check)
        check = NotebookCheck.objects.select_related(
            "student", "created_by__user", "homework_submission__homework", "group"
        ).get(pk=check.pk)
        return Response(
            NotebookCheckSerializer(check, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    @staticmethod
    def _group(request, data, submission, student):
        """The class the work belongs to, so weak topics never mix subjects."""
        if submission is not None:
            return submission.homework.group
        groups = visible_groups(request)
        if student is not None:
            groups = groups.filter(
                enrollments__student=student, enrollments__status="active"
            ).distinct()
        if data.get("group"):
            return get_object_or_404(groups, id=data["group"])
        if student is None:
            return None
        found = list(groups[:2])
        return found[0] if len(found) == 1 else None

    @extend_schema(request=NotebookReviewSerializer, responses=NotebookCheckSerializer)
    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        check = self.get_object()
        payload = NotebookReviewSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        final_score = payload.validated_data["final_score"]
        comment = payload.validated_data["teacher_comment"].strip()
        if final_score > check.max_score:
            raise ValidationError({"final_score": f"Ball {check.max_score} dan oshmasin."})
        submission = check.homework_submission
        if submission is not None and submission.homework.max_score is not None:
            if final_score != final_score.to_integral_value():
                raise ValidationError({"final_score": "Bu vazifa uchun butun ball kiriting."})
        elif (final_score * 2) != (final_score * 2).to_integral_value():
            raise ValidationError({"final_score": "Ball 0.5 qadam bilan qo‘yiladi."})

        with transaction.atomic():
            check.final_score = final_score
            check.teacher_comment = comment
            check.reviewed_by = _member(request)
            check.reviewed_at = timezone.now()
            check.save(
                update_fields=[
                    "final_score",
                    "teacher_comment",
                    "reviewed_by",
                    "reviewed_at",
                    "updated_at",
                ]
            )
            if submission is not None and payload.validated_data["apply_to_homework"]:
                with_score = submission.homework.max_score is not None
                homework_services.grade(
                    submission=submission,
                    score=int(final_score) if with_score else None,
                    feedback=comment or check.result.get("summary", ""),
                    actor=request.user,
                    request=request,
                )
        return Response(NotebookCheckSerializer(check, context={"request": request}).data)


class WeakTopicsView(AIView):
    allowed_roles = CHECKERS

    @extend_schema(
        parameters=[OpenApiParameter("group", str, description="Only checks of this group")],
        responses=WeakTopicsSerializer,
    )
    def get(self, request, pk):
        student = get_object_or_404(visible_students(request), id=pk)
        group = None
        if request.query_params.get("group"):
            group = get_object_or_404(
                Group.objects.filter(tenant=request.tenant), id=request.query_params["group"]
            )
        return Response(
            {
                "student": student.id,
                "student_name": student.full_name,
                "days": notebook.WEAK_TOPICS_DAYS,
                "topics": notebook.weak_topics(student, group=group),
            }
        )


class ChurnRiskView(AIView):
    """Ketish xavfi: who may leave, why, and what the administrator should do next."""

    allowed_roles = STAFF
    throttle_classes = [AIThrottle]
    CACHE_SECONDS = 15 * 60
    RETRY_SECONDS = 2 * 60  # after an AI failure, try again soon
    AI_TIMEOUT = 15

    @extend_schema(
        parameters=[
            OpenApiParameter("language", str, description="uz | ru | en"),
            OpenApiParameter("limit", int, description="1–100, default 20"),
            OpenApiParameter("refresh", bool, description="Recompute instead of the cache"),
        ],
        responses=inline_serializer(
            "ChurnRisk",
            fields={
                "generated_at": serializers.DateTimeField(),
                "demo": serializers.BooleanField(),
                "summary": serializers.CharField(),
                "counts": serializers.DictField(child=serializers.IntegerField()),
                "students": serializers.ListField(child=serializers.DictField()),
            },
        ),
    )
    def get(self, request):
        language = request.query_params.get("language") or _default_language(request)
        if language not in risk.LANGUAGES:
            language = "uz"
        try:
            limit = min(max(int(request.query_params.get("limit", 20)), 1), 100)
        except ValueError:
            limit = 20
        teacher = request.membership if request.membership.role == Role.TEACHER else None
        demo = service.status()["demo"]
        key = ":".join(
            [
                "ai-churn",
                str(request.tenant.id),
                str(getattr(teacher, "id", "all")),
                language,
                str(limit),
                "demo" if demo else "live",
            ]
        )
        if request.query_params.get("refresh") not in ("1", "true"):
            cached = cache.get(key)
            if cached is not None:
                return Response(cached)

        rows = risk.rank(risk.collect(request.tenant, teacher=teacher), language)
        counts = {level: sum(1 for row in rows if row["level"] == level) for level in risk.LEVELS}
        at_risk = [row for row in rows if row["level"] != "low"]
        summary, used_demo, ai_ok = risk.template_summary(rows, language), demo, True
        if at_risk:
            prompt, system = risk.build_prompt(at_risk, language)
            try:
                # A dashboard block must not wait long or break: on any AI failure the
                # transparent template actions stay and the page still loads.
                result = service.run(
                    request,
                    "churn_risk",
                    prompt,
                    system,
                    demo=lambda: risk.demo_answer(at_risk, language),
                    timeout=self.AI_TIMEOUT,
                    fallback=False,
                )
            except service.AIServiceError:
                ai_ok = False
            else:
                summary, used_demo = risk.apply_ai(at_risk, result.data, language), result.demo
        payload = {
            "generated_at": timezone.now(),
            "demo": used_demo,
            "language": language,
            "summary": summary,
            "ai_available": ai_ok,
            "counts": counts,
            "students": [risk.public_row(row) for row in rows[:limit]],
        }
        payload = serializers.JSONField().to_representation(payload)
        cache.set(key, payload, self.CACHE_SECONDS if ai_ok else self.RETRY_SECONDS)
        return Response(payload)


class ParentReportSerializer(serializers.Serializer):
    student = serializers.UUIDField()
    language = serializers.ChoiceField(choices=NotebookCheck.Language.choices, required=False)
    # send only: the text the teacher read (and maybe edited) in the preview
    text = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class ParentReportView(AIView):
    allowed_roles = STAFF

    def get_throttles(self):
        return [AIThrottle()]

    def _student(self, request):
        payload = ParentReportSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        student = get_object_or_404(
            visible_students(request).select_related("tenant"), id=data["student"]
        )
        return student, data.get("language") or _default_language(request), data

    @staticmethod
    def _body(student, language, text, demo, recipients):
        return {
            "student": str(student.id),
            "student_name": student.full_name,
            "language": language,
            "text": text,
            "demo": demo,
            "recipients": [parent_report.recipient(contact) for contact in recipients],
        }


class ParentReportPreviewView(ParentReportView):
    @extend_schema(
        request=ParentReportSerializer,
        responses=inline_serializer(
            "ParentReportPreview",
            fields={
                "student": serializers.UUIDField(),
                "student_name": serializers.CharField(),
                "language": serializers.CharField(),
                "text": serializers.CharField(),
                "demo": serializers.BooleanField(),
                "recipients": serializers.ListField(child=serializers.DictField()),
            },
        ),
    )
    def post(self, request):
        student, language, _data = self._student(request)
        text, demo, _facts = parent_report.generate(request, student, language)
        return Response(self._body(student, language, text, demo, parent_report.contacts(student)))


class ParentReportSendView(ParentReportView):
    @extend_schema(
        request=ParentReportSerializer,
        responses=inline_serializer(
            "ParentReportSent",
            fields={
                "sent": serializers.IntegerField(),
                "queued_only": serializers.BooleanField(),
                "text": serializers.CharField(),
            },
        ),
    )
    def post(self, request):
        student, language, data = self._student(request)
        found = parent_report.contacts(student)
        if not found:
            raise ValidationError(
                {"detail": "Ota-ona yoki o‘quvchining tasdiqlangan Telegram kontakti yo‘q."}
            )
        text = clean_str(data.get("text"), parent_report.MAX_CHARS)
        demo = False
        if not text:
            text, demo, _facts = parent_report.generate(request, student, language)
        messages, found = parent_report.deliver(student, text)
        body = self._body(student, language, text, demo, found)
        body.update({"sent": len(messages), "queued_only": not settings.TELEGRAM_BOT_TOKEN})
        return Response(body, status=status.HTTP_201_CREATED)


# --- AI-generator ------------------------------------------------------------------------------


def visible_groups(request):
    groups = Group.objects.filter(tenant=request.tenant).select_related("course")
    if request.membership.role == Role.TEACHER:
        groups = groups.filter(teacher=request.membership)
    return groups


class GroupWeakTopicsView(AIView):
    allowed_roles = STAFF

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        group = get_object_or_404(visible_groups(request), id=pk)
        return Response(
            {
                "group": str(group.id),
                "group_name": group.name,
                "days": notebook.WEAK_TOPICS_DAYS,
                "topics": generator.group_weak_topics(group),
            }
        )


class GeneratorSerializer(serializers.Serializer):
    group = serializers.UUIDField(required=False, allow_null=True)
    student = serializers.UUIDField(required=False, allow_null=True)
    topics = serializers.ListField(
        child=serializers.CharField(max_length=80), required=False, max_length=5
    )
    count = serializers.IntegerField(
        required=False, default=5, min_value=generator.MIN_TASKS, max_value=generator.MAX_TASKS
    )
    difficulty = serializers.ChoiceField(choices=generator.DIFFICULTIES, required=False)
    language = serializers.ChoiceField(choices=NotebookCheck.Language.choices, required=False)


class HomeworkGeneratorView(AIView):
    """Tasks on the weak topics of a student or a group; saved as homework by the teacher."""

    allowed_roles = STAFF

    def get_throttles(self):
        return [AIThrottle()]

    @extend_schema(
        request=GeneratorSerializer,
        responses=inline_serializer(
            "GeneratedHomework",
            fields={
                "title": serializers.CharField(),
                "intro": serializers.CharField(),
                "tasks": serializers.ListField(child=serializers.DictField()),
                "topics": serializers.ListField(child=serializers.CharField()),
                "description": serializers.CharField(),
                "answer_key": serializers.CharField(),
                "demo": serializers.BooleanField(),
            },
        ),
    )
    def post(self, request):
        payload = GeneratorSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        data = payload.validated_data
        language = data.get("language") or _default_language(request)
        group = student = None
        if data.get("group"):
            group = get_object_or_404(visible_groups(request), id=data["group"])
        if data.get("student"):
            student = get_object_or_404(visible_students(request), id=data["student"])
        if group is None and student is None:
            raise ValidationError({"detail": "Guruh yoki o‘quvchini tanlang."})

        topics = [clean_str(topic, 80) for topic in data.get("topics") or []]
        topics = [topic for topic in topics if topic]
        if not topics:
            found = (
                notebook.weak_topics(student, limit=3, group=group)
                if student is not None
                else generator.group_weak_topics(group, limit=3)
            )
            topics = [row["topic"] for row in found if row["topic"] and row["topic"] != "—"]
        if not topics:
            raise ValidationError(
                {"topics": "Zaif mavzular hali yo‘q — mavzuni o‘zingiz kiriting."}
            )
        student_ids = (
            [student.id]
            if student is not None
            else list(
                group.enrollments.filter(status="active").values_list("student_id", flat=True)
            )
        )
        mistakes = generator.mistake_types(
            topics, students=student_ids, tenant_id=request.tenant.id, group=group
        )
        course = group.course.name if group is not None else ""
        count, difficulty = data["count"], generator.pick_difficulty(data.get("difficulty"))
        prompt, system = generator.build_prompt(
            topics=topics,
            mistakes=mistakes,
            count=count,
            difficulty=difficulty,
            language=language,
            course=course,
            for_group=student is None,
        )
        ai_ok, demo = True, False
        try:
            result = service.run(
                request,
                "homework_generator",
                prompt,
                system,
                demo=lambda: generator.template(topics, count=count, language=language),
            )
        except service.AIServiceError:
            # Rule-based tasks only where they are real (equations); otherwise say "try again"
            # instead of handing the teacher empty placeholder exercises.
            if not generator.template_is_useful(topics):
                raise
            body, ai_ok = generator.template(topics, count=count, language=language), False
        else:
            demo = result.demo
            body = generator.normalize(result.data, topics=topics, count=count, language=language)
            if not body["tasks"]:
                body = generator.template(topics, count=count, language=language)
        body["tasks"] = [generator.verify(task) for task in body["tasks"]]
        body.update(
            {
                "topics": topics,
                "description": generator.homework_description(body),
                "answer_key": generator.answer_key(body),
                "demo": demo,
                "ai_available": ai_ok,
                "group": str(group.id) if group else None,
                "student": str(student.id) if student else None,
            }
        )
        return Response(body)


# --- weekly digests ----------------------------------------------------------------------------


class DigestView(AIView):
    CACHE_SECONDS = 60 * 60

    def get_throttles(self):
        return [AIThrottle()]

    def language(self, request):
        language = request.query_params.get("language") or _default_language(request)
        return language if language in digest.LANGUAGES else "uz"

    def cached(self, request, key, build):
        if request.query_params.get("refresh") not in ("1", "true"):
            hit = cache.get(key)
            if hit is not None:
                return Response(hit)
        payload = serializers.JSONField().to_representation(build())
        cache.set(key, payload, self.CACHE_SECONDS)
        return Response(payload)


class OwnerDigestView(DigestView):
    allowed_roles = [Role.OWNER, Role.ADMIN]

    @extend_schema(
        parameters=[
            OpenApiParameter("language", str, description="uz | ru | en"),
            OpenApiParameter("refresh", bool, description="Recompute instead of the cache"),
        ],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        language = self.language(request)

        def build():
            facts = digest.owner_facts(request.tenant)
            fallback = digest.owner_template(facts, language)
            prompt, system = digest.owner_prompt(facts, language)
            try:
                result = service.run(
                    request,
                    "owner_digest",
                    prompt,
                    system,
                    demo=lambda: fallback,
                    timeout=20,
                    fallback=False,
                )
                body, demo, ai_ok = digest.normalize_owner(result.data, fallback), result.demo, True
            except service.AIServiceError:
                body, demo, ai_ok = fallback, False, False
            return {
                **body,
                "facts": facts,
                "demo": demo,
                "ai_available": ai_ok,
                "language": language,
                "generated_at": timezone.now(),
            }

        key = f"ai-digest-owner:{request.tenant.id}:{language}:{service.status()['demo']}"
        return self.cached(request, key, build)


class StudentDigestView(DigestView):
    allowed_roles = [Role.STUDENT]

    @extend_schema(
        parameters=[
            OpenApiParameter("language", str, description="uz | ru | en"),
            OpenApiParameter("refresh", bool, description="Recompute instead of the cache"),
        ],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Profil topilmadi."})
        language = self.language(request)

        def build():
            facts = digest.student_facts(student)
            fallback = digest.student_template(facts, language)
            prompt, system = digest.student_prompt(facts, language)
            try:
                result = service.run(
                    request,
                    "student_digest",
                    prompt,
                    system,
                    demo=lambda: fallback,
                    timeout=20,
                    fallback=False,
                )
                body, demo, ai_ok = (
                    digest.normalize_student(result.data, fallback),
                    result.demo,
                    True,
                )
            except service.AIServiceError:
                body, demo, ai_ok = fallback, False, False
            return {
                **body,
                "facts": facts,
                "demo": demo,
                "ai_available": ai_ok,
                "language": language,
                "generated_at": timezone.now(),
            }

        key = f"ai-digest-student:{student.id}:{language}:{service.status()['demo']}"
        return self.cached(request, key, build)


# --- Yagona AI (personal tutor) -------------------------------------------------------------


class TutorMessageSerializer(serializers.Serializer):
    role = serializers.CharField(max_length=20, help_text="user | assistant")
    text = serializers.CharField(max_length=4000, trim_whitespace=True)


class TutorSerializer(serializers.Serializer):
    messages = TutorMessageSerializer(many=True, min_length=1, max_length=40)
    language = serializers.ChoiceField(choices=NotebookCheck.Language.choices, required=False)
    # Saved chat to continue; empty = a new chat is created and its id returned.
    chat = serializers.UUIDField(required=False, allow_null=True)


MAX_CHAT_MESSAGES = 200


def chat_summary(chat):
    last = chat.messages[-1]["text"] if chat.messages else ""
    return {
        "id": str(chat.id),
        "title": chat.title,
        "preview": last[:90],
        "count": len(chat.messages),
        "updated_at": chat.updated_at,
    }


class TutorView(AIView):
    """GET: greeting and starter questions (no model call). POST: the tutor's reply."""

    allowed_roles = [Role.STUDENT]

    def get_throttles(self):
        return [AIThrottle()] if self.request.method == "POST" else super().get_throttles()

    def _student(self, request):
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Profil topilmadi."})
        return student

    def _language(self, request, value=None):
        language = value or request.query_params.get("language") or _default_language(request)
        return language if language in notebook.LANGUAGES else "uz"

    @extend_schema(
        parameters=[OpenApiParameter("language", str, description="uz | ru | en")],
        responses=OpenApiTypes.OBJECT,
    )
    def get(self, request):
        ctx = tutor.context(self._student(request))
        return Response({**tutor.start(ctx, self._language(request)), **service.status()})

    def _payload(self, request):
        """JSON body, or multipart with a file: messages (JSON) or text, chat, language."""
        upload = request.FILES.get("file")
        if upload is None:
            return request.data, None
        attachment = attachments.read_attachment(upload)
        data = request.data
        try:
            messages = json.loads(data.get("messages") or "[]")
        except ValueError:
            raise ValidationError({"messages": "JSON bo‘lishi kerak."}) from None
        if not messages:
            text = str(data.get("text") or "").strip()
            language = self._language(request, data.get("language"))
            messages = [{"role": "user", "text": text or tutor.ANALYSE_FILE[language]}]
        payload = {"messages": messages, "chat": data.get("chat") or None}
        if data.get("language"):
            payload["language"] = data.get("language")
        return payload, attachment

    @extend_schema(request=TutorSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        data, attachment = self._payload(request)
        payload = TutorSerializer(data=data)
        payload.is_valid(raise_exception=True)
        incoming = tutor.clean_history(payload.validated_data["messages"])
        if not incoming or incoming[-1]["role"] != "user":
            raise ValidationError({"messages": "Oxirgi xabar o‘quvchidan bo‘lishi kerak."})
        language = self._language(request, payload.validated_data.get("language"))
        student = self._student(request)
        chat = None
        if payload.validated_data.get("chat"):
            chat = get_object_or_404(
                TutorChat.objects.filter(tenant=request.tenant, student=student),
                id=payload.validated_data["chat"],
            )
        # A saved chat is the source of truth: only the new question comes from the client.
        history = (
            tutor.clean_history([*chat.messages, incoming[-1]]) if chat is not None else incoming
        )
        ctx = tutor.context(student)
        lab_results = tutor.lab(history)
        profile = tutor.analysis(student)
        images, extra = attachments.for_model(attachment)
        prompt, system = tutor.build_prompt(ctx, history, language, lab_results, profile, extra)
        result = service.run(
            request,
            "tutor",
            prompt,
            system,
            images,
            demo=lambda: tutor.demo_answer(ctx, language),
            timeout=60 if attachment else None,
        )
        body = tutor.normalize(result.data, tutor.demo_answer(ctx, language))
        if chat is None:
            chat = TutorChat(tenant=request.tenant, student=student, messages=[])
        if not chat.title:
            chat.title = clean_str(incoming[-1]["text"], 60)
        chat.messages = [
            *chat.messages,
            {
                "role": "user",
                "text": incoming[-1]["text"],
                **({"attachment": attachments.summary(attachment)} if attachment else {}),
            },
            {"role": "assistant", "text": body["reply"], "lab": lab_results},
        ][-MAX_CHAT_MESSAGES:]
        chat.save()
        return Response(
            {**body, "lab": lab_results, "demo": result.demo, "chat": chat_summary(chat)}
        )


class VocabSentenceSerializer(serializers.Serializer):
    word_id = serializers.UUIDField()
    sentence = serializers.CharField(
        max_length=vocab_check.MAX_SENTENCE_CHARS, trim_whitespace=True
    )
    language = serializers.ChoiceField(choices=NotebookCheck.Language.choices, required=False)


class VocabSentenceView(AIView):
    """Vocabulary practice «make a sentence»: AI checks it, the word's progress is saved."""

    allowed_roles = [Role.STUDENT]

    def get_throttles(self):
        return [AIThrottle()]

    @extend_schema(request=VocabSentenceSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request):
        payload = VocabSentenceSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Profil topilmadi."})
        word = get_object_or_404(
            vocab_services.practice_words(student), id=payload.validated_data["word_id"]
        )
        sentence = payload.validated_data["sentence"]
        language = payload.validated_data.get("language") or _default_language(request)
        language = language if language in notebook.LANGUAGES else "uz"
        fallback = vocab_check.demo_check(word, sentence, language)
        prompt, system = vocab_check.build_prompt(word, sentence, language)
        result = service.run(request, "vocab_sentence", prompt, system, demo=lambda: fallback)
        verdict = vocab_check.normalize(result.data, fallback)
        progress = vocab_services.review_word(student=student, word=word, known=verdict["correct"])
        return Response(
            {
                **verdict,
                "word": str(word.id),
                "box": progress.box,
                "next_review_at": progress.next_review_at,
                "demo": result.demo,
            }
        )


class TutorChatViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.DestroyModelMixin, GenericViewSet
):
    """The student's saved Yagona AI chats: list, open, rename (PATCH title), delete."""

    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = [Role.STUDENT]
    queryset = TutorChat.objects.all()

    def get_queryset(self):
        student = linked_student(self.request)
        if student is None:
            return TutorChat.objects.none()
        return TutorChat.objects.filter(tenant=self.request.tenant, student=student)

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def list(self, request):
        rows = self.get_queryset()[:100]
        return Response({"results": [chat_summary(chat) for chat in rows]})

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def retrieve(self, request, pk=None):
        chat = self.get_object()
        return Response({**chat_summary(chat), "messages": chat.messages})

    @extend_schema(request=OpenApiTypes.OBJECT, responses=OpenApiTypes.OBJECT)
    def partial_update(self, request, pk=None):
        chat = self.get_object()
        title = clean_str(request.data.get("title"), 120)
        if not title:
            raise ValidationError({"title": "Nom bo‘sh bo‘lmasin."})
        chat.title = title
        chat.save(update_fields=["title", "updated_at"])
        return Response(chat_summary(chat))
