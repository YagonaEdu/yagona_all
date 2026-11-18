from django.urls import path
from rest_framework.routers import DefaultRouter

from . import platform_views, views

router = DefaultRouter(trailing_slash=False)
router.register("ai/notebook-checks", views.NotebookCheckViewSet, basename="ai-notebook-check")
router.register("ai/tutor/chats", views.TutorChatViewSet, basename="ai-tutor-chat")

urlpatterns = router.urls + [
    path(
        "platform/ai/usage", platform_views.PlatformAIUsageView.as_view(), name="platform-ai-usage"
    ),
    path(
        "platform/ai/centers/<uuid:pk>",
        platform_views.PlatformAIAccessView.as_view(),
        name="platform-ai-access",
    ),
    path("ai/status", views.AIStatusView.as_view(), name="ai-status"),
    path("ai/tutor", views.TutorView.as_view(), name="ai-tutor"),
    path("ai/vocab-sentence", views.VocabSentenceView.as_view(), name="ai-vocab-sentence"),
    path("ai/churn-risk", views.ChurnRiskView.as_view(), name="ai-churn-risk"),
    path(
        "ai/parent-reports/preview",
        views.ParentReportPreviewView.as_view(),
        name="ai-parent-report-preview",
    ),
    path(
        "ai/parent-reports/send",
        views.ParentReportSendView.as_view(),
        name="ai-parent-report-send",
    ),
    path(
        "ai/groups/<uuid:pk>/weak-topics",
        views.GroupWeakTopicsView.as_view(),
        name="ai-group-weak-topics",
    ),
    path(
        "ai/homework-generator",
        views.HomeworkGeneratorView.as_view(),
        name="ai-homework-generator",
    ),
    path("ai/digest/owner", views.OwnerDigestView.as_view(), name="ai-digest-owner"),
    path("ai/digest/student", views.StudentDigestView.as_view(), name="ai-digest-student"),
    path(
        "ai/students/<uuid:pk>/weak-topics",
        views.WeakTopicsView.as_view(),
        name="ai-weak-topics",
    ),
]
