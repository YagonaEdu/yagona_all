from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import AttendanceViewSet, LessonAttendanceView

router = DefaultRouter(trailing_slash=False)
router.register("attendance", AttendanceViewSet)

urlpatterns = router.urls + [
    path(
        "lessons/<uuid:lesson_id>/attendance",
        LessonAttendanceView.as_view(),
        name="lesson-attendance",
    ),
]
