from rest_framework.routers import DefaultRouter

from .views import LeadStageViewSet, LeadViewSet, TagViewSet

router = DefaultRouter(trailing_slash=False)
router.register("lead-stages", LeadStageViewSet)
router.register("tags", TagViewSet)
router.register("leads", LeadViewSet)

urlpatterns = router.urls
