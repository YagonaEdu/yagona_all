from rest_framework.routers import DefaultRouter

from .views import SelfTestViewSet

router = DefaultRouter(trailing_slash=False)
router.register("self-tests", SelfTestViewSet, basename="self-tests")

urlpatterns = router.urls
