from rest_framework.routers import DefaultRouter

from .learning_views import TeachingMaterialViewSet

router = DefaultRouter(trailing_slash=False)
router.register("materials", TeachingMaterialViewSet, basename="materials")

urlpatterns = router.urls
