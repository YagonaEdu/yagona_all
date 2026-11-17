from django.urls import path
from rest_framework.routers import DefaultRouter

from .center_views import (
    CenterNotificationInboxViewSet,
    CenterNotificationSentViewSet,
    DeviceTokenViewSet,
    NotificationReadAllView,
    NotificationReadOneView,
    NotificationSendView,
    NotificationUnreadCountView,
)
from .views import (
    NotificationContactViewSet,
    NotificationOutboxViewSet,
    NotificationTemplateViewSet,
    TelegramWebhookView,
)

router = DefaultRouter(trailing_slash=False)
router.register("notification-contacts", NotificationContactViewSet)
router.register("notification-templates", NotificationTemplateViewSet)
router.register("notification-outbox", NotificationOutboxViewSet)
router.register("notifications", CenterNotificationInboxViewSet, basename="notifications")
router.register("notifications/sent", CenterNotificationSentViewSet, basename="notifications-sent")
router.register("notifications/devices", DeviceTokenViewSet, basename="notification-devices")

urlpatterns = router.urls + [
    path("notifications/send", NotificationSendView.as_view(), name="notifications-send"),
    path(
        "notifications/read-all", NotificationReadAllView.as_view(), name="notifications-read-all"
    ),
    path(
        "notifications/<uuid:notification_id>/read",
        NotificationReadOneView.as_view(),
        name="notifications-read-one",
    ),
    path(
        "notifications/unread-count",
        NotificationUnreadCountView.as_view(),
        name="notifications-unread-count",
    ),
    path("notifications/telegram/webhook", TelegramWebhookView.as_view(), name="telegram-webhook"),
]
