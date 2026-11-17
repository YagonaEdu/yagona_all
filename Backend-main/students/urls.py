from rest_framework.routers import DefaultRouter

from .views import GuardianViewSet, StudentGuardianViewSet, StudentViewSet

router = DefaultRouter(trailing_slash=False)
router.register("students", StudentViewSet)
router.register("guardians", GuardianViewSet)
router.register("student-guardians", StudentGuardianViewSet)

urlpatterns = router.urls
