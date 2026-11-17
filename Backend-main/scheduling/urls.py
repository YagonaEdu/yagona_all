from rest_framework.routers import DefaultRouter

from .views import LessonViewSet, ScheduleRuleViewSet

router = DefaultRouter(trailing_slash=False)
router.register("schedule-rules", ScheduleRuleViewSet)
router.register("lessons", LessonViewSet)

urlpatterns = router.urls
