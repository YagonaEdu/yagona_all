from django.urls import path

from .views import DashboardSummaryView, TeacherDashboardView

urlpatterns = [
    path("dashboard/summary", DashboardSummaryView.as_view(), name="dashboard-summary"),
    path("teacher/dashboard", TeacherDashboardView.as_view(), name="teacher-dashboard"),
]
