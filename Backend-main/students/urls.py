from django.urls import path
from rest_framework.routers import DefaultRouter

from .parent_views import (
    ParentChildrenView,
    ParentHomeworkView,
    ParentNotificationsView,
    ParentOverviewView,
    ParentPaymentsView,
    ParentProfileView,
    ParentProgressView,
    ParentScheduleView,
)
from .views import GuardianViewSet, StudentGuardianViewSet, StudentViewSet

router = DefaultRouter(trailing_slash=False)
router.register("students", StudentViewSet)
router.register("guardians", GuardianViewSet)
router.register("student-guardians", StudentGuardianViewSet)

# Parent cabinet (read-only, a parent's own children only).
urlpatterns = router.urls + [
    path("parent/children", ParentChildrenView.as_view()),
    path("parent/children/<uuid:pk>/overview", ParentOverviewView.as_view()),
    path("parent/children/<uuid:pk>/schedule", ParentScheduleView.as_view()),
    path("parent/children/<uuid:pk>/progress", ParentProgressView.as_view()),
    path("parent/children/<uuid:pk>/homework", ParentHomeworkView.as_view()),
    path("parent/children/<uuid:pk>/payments", ParentPaymentsView.as_view()),
    path("parent/notifications", ParentNotificationsView.as_view()),
    path("parent/profile", ParentProfileView.as_view()),
]
