from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("core.urls")),
    path("api/v1/", include("users.urls")),
    path("api/v1/", include("tenants.urls")),
    path("api/v1/", include("crm.urls")),
    path("api/v1/", include("students.urls")),
    path("api/v1/", include("academics.urls")),
    path("api/v1/", include("scheduling.urls")),
    path("api/v1/", include("attendance.urls")),
    path("api/v1/", include("billing.urls")),
    path("api/v1/", include("notifications.urls")),
    path("api/v1/", include("analytics.urls")),
    path("api/v1/", include("assignments.urls")),
    path("api/v1/", include("homework.urls")),
    path("api/v1/", include("vocab.urls")),
    path("api/v1/", include("mathlab.urls")),
    path("api/v1/", include("ai.urls")),
    path("api/v1/", include("selftests.urls")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
