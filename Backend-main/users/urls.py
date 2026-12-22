from django.urls import re_path

from .security_views import (
    LogoutOthersView,
    TwoFactorConfirmView,
    TwoFactorDisableView,
    TwoFactorRecoveryView,
    TwoFactorSetupView,
    TwoFactorView,
)
from .views import (
    ChangePasswordView,
    LogoutView,
    MeView,
    MyPhotoView,
    MyTenantsView,
    TokenRefreshView,
    TokenView,
)

urlpatterns = [
    re_path(r"^auth/token/?$", TokenView.as_view(), name="token"),
    re_path(r"^auth/refresh/?$", TokenRefreshView.as_view(), name="token-refresh"),
    re_path(r"^auth/logout/?$", LogoutView.as_view(), name="logout"),
    # Under auth/ on purpose: only these paths receive the refresh cookie.
    re_path(r"^auth/logout-others/?$", LogoutOthersView.as_view(), name="logout-others"),
    re_path(r"^auth/2fa/?$", TwoFactorView.as_view(), name="two-factor"),
    re_path(r"^auth/2fa/setup/?$", TwoFactorSetupView.as_view(), name="two-factor-setup"),
    re_path(r"^auth/2fa/confirm/?$", TwoFactorConfirmView.as_view(), name="two-factor-confirm"),
    re_path(r"^auth/2fa/recovery/?$", TwoFactorRecoveryView.as_view(), name="two-factor-recovery"),
    re_path(r"^auth/2fa/disable/?$", TwoFactorDisableView.as_view(), name="two-factor-disable"),
    re_path(r"^me/?$", MeView.as_view(), name="me"),
    re_path(r"^me/password/?$", ChangePasswordView.as_view(), name="me-password"),
    re_path(r"^me/photo/?$", MyPhotoView.as_view(), name="me-photo"),
    re_path(r"^me/tenants/?$", MyTenantsView.as_view(), name="my-tenants"),
]
