from rest_framework.routers import DefaultRouter

from .views import HomeworkSubmissionViewSet, HomeworkViewSet

router = DefaultRouter(trailing_slash=False)
router.register("homeworks", HomeworkViewSet, basename="homeworks")
router.register("homework-submissions", HomeworkSubmissionViewSet, basename="homework-submissions")

urlpatterns = router.urls
