from rest_framework.routers import DefaultRouter

from .views import CourseViewSet, EnrollmentViewSet, GroupViewSet, RoomViewSet

router = DefaultRouter(trailing_slash=False)
router.register("courses", CourseViewSet)
router.register("groups", GroupViewSet)
router.register("enrollments", EnrollmentViewSet)
router.register("rooms", RoomViewSet)

urlpatterns = router.urls
