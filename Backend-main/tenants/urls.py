from django.urls import path
from rest_framework.routers import DefaultRouter

from .platform_views import (
    PlatformLogViewSet,
    PlatformPlanViewSet,
    PlatformStudentViewSet,
    PlatformTenantViewSet,
)
from .settings_views import (
    TenantAccessView,
    TenantSettingsResetBrandingView,
    TenantSettingsView,
)
from .views import SalaryRecordViewSet, StaffViewSet

router = DefaultRouter(trailing_slash=False)
router.register("staff", StaffViewSet, basename="staff")
router.register("salary-records", SalaryRecordViewSet, basename="salary-records")
router.register("platform/plans", PlatformPlanViewSet, basename="platform-plans")
router.register("platform/tenants", PlatformTenantViewSet, basename="platform-tenants")
router.register("platform/students", PlatformStudentViewSet, basename="platform-students")
router.register("platform/audit", PlatformLogViewSet, basename="platform-audit")

urlpatterns = router.urls + [
    path("tenant/access", TenantAccessView.as_view(), name="tenant-access"),
    path("tenant/settings", TenantSettingsView.as_view(), name="tenant-settings"),
    path(
        "tenant/settings/reset-branding",
        TenantSettingsResetBrandingView.as_view(),
        name="tenant-settings-reset-branding",
    ),
]
