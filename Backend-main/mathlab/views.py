from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet

from academics.models import Group
from core.viewsets import TenantModelViewSet
from students.services import linked_student
from tenants.models import Membership

from . import serializers as out
from . import services
from .models import (
    LessonProgress,
    MathAccess,
    MathCategory,
    MathExercise,
    MathTopic,
    QuizAttempt,
)

Role = Membership.Role
MANAGERS = [Role.OWNER, Role.ADMIN]
STAFF = [*MANAGERS, Role.TEACHER]
READERS = [*STAFF, Role.STUDENT]
STUDENT_ONLY = [Role.STUDENT]
LANG_PARAM = OpenApiParameter("lang", OpenApiTypes.STR, description="ru | uz | en")


class MathNotEnabled(APIException):
    status_code = status.HTTP_403_FORBIDDEN
    default_detail = "Математика не подключена для вашей группы."
    default_code = "math_not_enabled"


class MathView(APIView):
    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = READERS

    def lang(self):
        return services.pick_language(self.request)

    def student(self, *, required=True):
        """The signed-in student (access checked), or None for staff previewing the library."""
        student = linked_student(self.request)
        if student is None:
            if required or self.request.membership.role == Role.STUDENT:
                raise ValidationError({"detail": "Профиль ученика не найден."})
            return None
        if not services.student_has_access(student):
            raise MathNotEnabled()
        return student

    def lesson(self, slug):
        return get_object_or_404(services.published_lessons(), slug=slug)


class StudentMathView(MathView):
    allowed_roles = STUDENT_ONLY


# --- dashboard and library -------------------------------------------------------


class SummaryView(StudentMathView):
    @extend_schema(parameters=[LANG_PARAM], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        student = linked_student(request)
        if student is None:
            raise ValidationError({"detail": "Профиль ученика не найден."})
        if not services.student_has_access(student):
            return Response({"enabled": False})
        lang = self.lang()
        data = services.summary(student)
        next_lesson = data.pop("next_lesson")
        recent = data.pop("recent")
        return Response(
            {
                "enabled": True,
                **data,
                "next_lesson": out.lesson_brief(next_lesson, lang) if next_lesson else None,
                "recent": [out.lesson_brief(item.lesson, lang, item) for item in recent],
            }
        )


class CategoriesView(MathView):
    @extend_schema(parameters=[LANG_PARAM], responses=OpenApiTypes.OBJECT)
    def get(self, request):
        student = self.student(required=False)
        lang = self.lang()
        topics = (
            MathTopic.objects.filter(is_published=True, category__is_published=True)
            .select_related("category")
            .annotate(lessons_total=Count("lessons", filter=Q(lessons__is_published=True)))
        )
        completed = {}
        if student is not None:
            completed = dict(
                LessonProgress.objects.filter(
                    student=student,
                    status=LessonProgress.Status.COMPLETED,
                    lesson__is_published=True,
                )
                .values_list("lesson__topic_id")
                .annotate(total=Count("id"))
            )
        by_category = {}
        for topic in topics:
            by_category.setdefault(topic.category_id, []).append(
                out.topic_data(
                    topic,
                    lang,
                    lessons_total=topic.lessons_total,
                    lessons_completed=completed.get(topic.id, 0),
                )
            )
        categories = MathCategory.objects.filter(is_published=True)
        return Response(
            [
                out.category_data(category, lang, by_category.get(category.id, []))
                for category in categories
            ]
        )


class TopicView(MathView):
    @extend_schema(parameters=[LANG_PARAM], responses=OpenApiTypes.OBJECT)
    def get(self, request, slug):
        student = self.student(required=False)
        lang = self.lang()
        topic = get_object_or_404(
            MathTopic.objects.select_related("category"),
            slug=slug,
            is_published=True,
            category__is_published=True,
        )
        lessons = list(topic.lessons.filter(is_published=True).select_related("topic"))
        progress = {}
        if student is not None:
            progress = {
                item.lesson_id: item
                for item in LessonProgress.objects.filter(student=student, lesson__in=lessons)
            }
        done = sum(
            1 for item in progress.values() if item.status == LessonProgress.Status.COMPLETED
        )
        return Response(
            {
                **out.topic_data(topic, lang, lessons_total=len(lessons), lessons_completed=done),
                "category_title": services.text(topic.category.title, lang),
                "lessons": [
                    out.lesson_brief(lesson, lang, progress.get(lesson.id)) for lesson in lessons
                ],
            }
        )


class LessonView(MathView):
    @extend_schema(parameters=[LANG_PARAM], responses=OpenApiTypes.OBJECT)
    def get(self, request, slug):
        student = self.student(required=False)
        lang = self.lang()
        lesson = self.lesson(slug)
        siblings = list(lesson.topic.lessons.filter(is_published=True).only("id", "slug", "title"))
        index = next(i for i, item in enumerate(siblings) if item.id == lesson.id)

        def brief(item):
            return {"slug": item.slug, "title": services.text(item.title, lang)}

        neighbours = (
            brief(siblings[index - 1]) if index > 0 else None,
            brief(siblings[index + 1]) if index + 1 < len(siblings) else None,
        )
        progress = (
            LessonProgress.objects.filter(student=student, lesson=lesson).first()
            if student
            else None
        )
        exercises = list(lesson.exercises.all())
        Purpose = MathExercise.Purpose
        return Response(
            out.lesson_detail(
                lesson,
                lang,
                progress=progress,
                blocks=lesson.blocks.all(),
                practice=[item for item in exercises if item.purpose == Purpose.PRACTICE],
                quiz=[item for item in exercises if item.purpose == Purpose.QUIZ],
                neighbours=neighbours,
            )
        )


# --- student actions -------------------------------------------------------------


class LessonOpenView(StudentMathView):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        progress = services.open_lesson(student=self.student(), lesson=self.lesson(slug))
        return Response(out.progress_data(progress))


class LessonTimeView(StudentMathView):
    @extend_schema(request=out.TimeInputSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        payload = out.TimeInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        progress = services.add_time(
            student=self.student(),
            lesson=self.lesson(slug),
            seconds=payload.validated_data["seconds"],
        )
        return Response(out.progress_data(progress))


class LessonCompleteView(StudentMathView):
    @extend_schema(request=None, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        student = self.student()
        lesson = self.lesson(slug)
        if services.quiz_exercises(lesson).exists():
            raise ValidationError({"detail": "Урок засчитывается после теста."})
        progress = services.complete_lesson(student=student, lesson=lesson)
        return Response(out.progress_data(progress))


class LessonQuizView(StudentMathView):
    @extend_schema(request=out.QuizInputSerializer, responses=OpenApiTypes.OBJECT)
    def post(self, request, slug):
        student = self.student()
        lesson = self.lesson(slug)
        if not services.quiz_exercises(lesson).exists():
            raise ValidationError({"detail": "В этом уроке нет теста."})
        payload = out.QuizInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        attempt, details, progress = services.grade_quiz(
            student=student,
            lesson=lesson,
            answers=payload.validated_data["answers"],
            lang=self.lang(),
        )
        return Response(
            {
                **out.quiz_attempt_data(attempt),
                "pass_score": lesson.pass_score,
                "answers": details,
                "progress": out.progress_data(progress),
            },
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, slug):
        attempts = QuizAttempt.objects.filter(student=self.student(), lesson=self.lesson(slug))
        return Response([out.quiz_attempt_data(item) for item in attempts[:20]])


class ExerciseCheckView(StudentMathView):
    @extend_schema(
        parameters=[LANG_PARAM], request=out.CheckInputSerializer, responses=OpenApiTypes.OBJECT
    )
    def post(self, request, pk):
        student = self.student()
        exercise = get_object_or_404(
            MathExercise.objects.select_related("lesson"),
            pk=pk,
            purpose=MathExercise.Purpose.PRACTICE,
            lesson__in=services.published_lessons(),
        )
        payload = out.CheckInputSerializer(data=request.data)
        payload.is_valid(raise_exception=True)
        result = services.check_practice(
            student=student,
            exercise=exercise,
            given=payload.validated_data["answer"],
            give_up=payload.validated_data["give_up"],
            lang=self.lang(),
        )
        return Response(result)


# --- staff -----------------------------------------------------------------------


class MathAccessViewSet(
    mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin, GenericViewSet
):
    """Where the centre turned the module on: the whole centre, a course or a group."""

    permission_classes = TenantModelViewSet.permission_classes
    serializer_class = out.MathAccessSerializer
    allowed_roles = MANAGERS
    pagination_class = None
    queryset = MathAccess.objects.none()

    def get_queryset(self):
        return MathAccess.objects.filter(tenant=self.request.tenant).select_related(
            "course", "group"
        )

    def perform_create(self, serializer):
        serializer.save(tenant=self.request.tenant, enabled_by=self.request.user)


class GroupProgressView(MathView):
    allowed_roles = STAFF

    @extend_schema(responses=OpenApiTypes.OBJECT)
    def get(self, request, pk):
        group = get_object_or_404(Group, pk=pk, tenant=request.tenant)
        membership = request.membership
        if membership.role == Role.TEACHER and group.teacher_id != membership.id:
            raise PermissionDenied("Можно смотреть только свои группы.")
        return Response(services.group_progress(group))
