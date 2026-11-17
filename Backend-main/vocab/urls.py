from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    PracticeAddView,
    PracticeReviewView,
    PracticeView,
    VocabAttemptViewSet,
    VocabExamViewSet,
    VocabListViewSet,
)

router = DefaultRouter(trailing_slash=False)
router.register("vocab-lists", VocabListViewSet, basename="vocab-lists")
router.register("vocab-exams", VocabExamViewSet, basename="vocab-exams")
router.register("vocab-attempts", VocabAttemptViewSet, basename="vocab-attempts")

urlpatterns = router.urls + [
    path("vocab-practice", PracticeView.as_view(), name="vocab-practice"),
    path("vocab-practice/review", PracticeReviewView.as_view(), name="vocab-practice-review"),
    path("vocab-practice/add", PracticeAddView.as_view(), name="vocab-practice-add"),
]
