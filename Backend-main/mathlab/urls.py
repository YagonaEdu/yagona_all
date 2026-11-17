from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter(trailing_slash=False)
router.register("math/access", views.MathAccessViewSet, basename="math-access")

urlpatterns = router.urls + [
    path("math/summary", views.SummaryView.as_view(), name="math-summary"),
    path("math/categories", views.CategoriesView.as_view(), name="math-categories"),
    path("math/topics/<slug:slug>", views.TopicView.as_view(), name="math-topic"),
    path("math/lessons/<slug:slug>", views.LessonView.as_view(), name="math-lesson"),
    path("math/lessons/<slug:slug>/open", views.LessonOpenView.as_view(), name="math-lesson-open"),
    path("math/lessons/<slug:slug>/time", views.LessonTimeView.as_view(), name="math-lesson-time"),
    path(
        "math/lessons/<slug:slug>/complete",
        views.LessonCompleteView.as_view(),
        name="math-lesson-complete",
    ),
    path("math/lessons/<slug:slug>/quiz", views.LessonQuizView.as_view(), name="math-lesson-quiz"),
    path(
        "math/exercises/<uuid:pk>/check",
        views.ExerciseCheckView.as_view(),
        name="math-exercise-check",
    ),
    path(
        "math/groups/<uuid:pk>/progress",
        views.GroupProgressView.as_view(),
        name="math-group-progress",
    ),
]
