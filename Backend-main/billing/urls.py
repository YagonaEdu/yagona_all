from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    InvoiceViewSet,
    LedgerViewSet,
    PaymentViewSet,
    PaymentWebhookView,
    PlanViewSet,
    SubscriptionViewSet,
)

router = DefaultRouter(trailing_slash=False)
router.register("plans", PlanViewSet)
router.register("subscriptions", SubscriptionViewSet)
router.register("invoices", InvoiceViewSet)
router.register("payments", PaymentViewSet)
router.register("lesson-credits", LedgerViewSet)

urlpatterns = router.urls + [
    path(
        "payments/webhooks/<uuid:tenant_id>/<str:provider_name>",
        PaymentWebhookView.as_view(),
        name="payment-webhook",
    )
]
