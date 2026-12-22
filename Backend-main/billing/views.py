from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.exceptions import MethodNotAllowed, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from core.viewsets import TenantModelViewSet, TenantReadOnlyModelViewSet
from students.services import linked_student
from tenants.models import Membership, Tenant

from .models import (
    Invoice,
    LessonCreditLedger,
    Payment,
    PaymentEvent,
    StudentSubscription,
    SubscriptionPlan,
)
from .providers import get_provider
from .serializers import (
    InvoiceSerializer,
    LessonCreditLedgerSerializer,
    PaymentSerializer,
    PaymentWebhookResponseSerializer,
    PaymentWebhookSerializer,
    StudentSubscriptionSerializer,
    SubscriptionPlanSerializer,
)

FINANCE_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN, Membership.Role.ACCOUNTANT]
STUDENT_READ_ROLES = [*FINANCE_ROLES, Membership.Role.STUDENT]
TEACHER_INVOICE_READ_ROLES = [*STUDENT_READ_ROLES, Membership.Role.TEACHER]


class NoDeleteMixin:
    def destroy(self, request, *args, **kwargs):
        raise MethodNotAllowed("DELETE", "Financial records cannot be deleted.")


class PlanViewSet(TenantModelViewSet):
    queryset = SubscriptionPlan.objects.all()
    serializer_class = SubscriptionPlanSerializer
    role_permissions = {
        "list": STUDENT_READ_ROLES,
        "retrieve": STUDENT_READ_ROLES,
        "create": FINANCE_ROLES,
        "update": FINANCE_ROLES,
        "partial_update": FINANCE_ROLES,
        "destroy": FINANCE_ROLES,
    }
    filterset_fields = ["billing_type", "is_active"]


class SubscriptionViewSet(NoDeleteMixin, TenantModelViewSet):
    queryset = StudentSubscription.objects.select_related("student", "plan")
    serializer_class = StudentSubscriptionSerializer
    role_permissions = {
        "list": STUDENT_READ_ROLES,
        "retrieve": STUDENT_READ_ROLES,
        "create": FINANCE_ROLES,
        "update": FINANCE_ROLES,
        "partial_update": FINANCE_ROLES,
    }
    filterset_fields = ["student", "plan", "status"]

    def get_queryset(self):
        queryset = super().get_queryset()
        student = linked_student(self.request)
        if student:
            return queryset.filter(student=student)
        membership = getattr(self.request, "membership", None)
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        return queryset


class TeacherInvoiceSerializer(InvoiceSerializer):
    """What a teacher sees of a student's invoice: whether and how much is owed, not the
    price list, the payments or the notes."""

    HIDDEN = ("number", "subscription", "amount", "paid_amount", "description")

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for name in self.HIDDEN:
            data.pop(name, None)
        return data


class InvoiceViewSet(NoDeleteMixin, TenantModelViewSet):
    queryset = Invoice.objects.select_related("student", "subscription")
    serializer_class = InvoiceSerializer

    def get_serializer_class(self):
        membership = getattr(self.request, "membership", None)
        if membership and membership.role == Membership.Role.TEACHER:
            return TeacherInvoiceSerializer
        return super().get_serializer_class()

    role_permissions = {
        "list": TEACHER_INVOICE_READ_ROLES,
        "retrieve": TEACHER_INVOICE_READ_ROLES,
        "create": FINANCE_ROLES,
        "update": FINANCE_ROLES,
        "partial_update": FINANCE_ROLES,
    }
    filterset_fields = ["student", "status", "currency"]
    search_fields = ["number", "student__full_name"]
    ordering_fields = ["created_at", "due_at", "amount", "paid_amount"]

    def get_queryset(self):
        queryset = super().get_queryset()
        student = linked_student(self.request)
        if student:
            return queryset.filter(student=student)
        membership = getattr(self.request, "membership", None)
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()  # student role without a linked card
        if membership and membership.role == Membership.Role.TEACHER:
            return queryset.filter(
                student__enrollments__group__teacher=membership,
                student__enrollments__status="active",
            ).distinct()
        return queryset


class PaymentViewSet(NoDeleteMixin, TenantModelViewSet):
    queryset = Payment.objects.select_related("invoice", "invoice__student")
    serializer_class = PaymentSerializer
    # A payment is a cash record: once taken it is never edited (that would bypass
    # record_payment, the invoice recalculation and the audit log).
    http_method_names = ["get", "post", "head", "options"]
    allowed_roles = FINANCE_ROLES
    role_permissions = {
        "list": STUDENT_READ_ROLES,
        "retrieve": STUDENT_READ_ROLES,
    }
    filterset_fields = ["invoice", "method", "status"]
    ordering_fields = ["paid_at", "amount", "created_at"]

    def get_queryset(self):
        queryset = super().get_queryset()
        student = linked_student(self.request)
        if student:
            return queryset.filter(invoice__student=student)
        membership = getattr(self.request, "membership", None)
        if membership and membership.role == Membership.Role.STUDENT:
            return queryset.none()
        return queryset


class LedgerViewSet(TenantReadOnlyModelViewSet):
    queryset = LessonCreditLedger.objects.select_related("subscription", "attendance")
    serializer_class = LessonCreditLedgerSerializer
    allowed_roles = FINANCE_ROLES
    filterset_fields = ["subscription", "attendance", "kind"]


class PaymentWebhookThrottle(AnonRateThrottle):
    scope = "payment_webhook"
    rate = "120/min"

    def get_rate(self):
        return self.rate


class PaymentWebhookView(APIView):
    authentication_classes = []
    throttle_classes = [PaymentWebhookThrottle]
    permission_classes = [AllowAny]

    @extend_schema(
        request=PaymentWebhookSerializer, responses={202: PaymentWebhookResponseSerializer}
    )
    def post(self, request, tenant_id, provider_name):
        tenant = get_object_or_404(Tenant, id=tenant_id, is_active=True)
        try:
            provider = get_provider(provider_name)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc
        # Raw bytes, read before request.data parses them: the signature covers the exact body.
        if not provider.verify(request.headers, request.body, tenant.id):
            raise PermissionDenied("Invalid webhook signature.")
        if not isinstance(request.data, dict):
            raise ValidationError("Expected a JSON object.")
        external_id = str(request.data.get("external_id", ""))
        if not external_id:
            raise ValidationError({"external_id": "This field is required."})
        if len(external_id) > PaymentEvent._meta.get_field("external_id").max_length:
            raise ValidationError({"external_id": "Too long."})
        lookup = {"tenant": tenant, "provider": provider_name, "external_id": external_id}
        try:
            with transaction.atomic():
                event, created = PaymentEvent.objects.get_or_create(
                    **lookup, defaults={"payload": request.data}
                )
        except IntegrityError:
            # The same event delivered twice at once: the other request stored it.
            event, created = PaymentEvent.objects.get(**lookup), False
        return Response({"event_id": event.id, "created": created}, status=status.HTTP_202_ACCEPTED)
