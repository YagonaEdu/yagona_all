from django.urls import re_path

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
    re_path(r"^me/?$", MeView.as_view(), name="me"),
    re_path(r"^me/password/?$", ChangePasswordView.as_view(), name="me-password"),
    re_path(r"^me/photo/?$", MyPhotoView.as_view(), name="me-photo"),
    re_path(r"^me/tenants/?$", MyTenantsView.as_view(), name="my-tenants"),
]
