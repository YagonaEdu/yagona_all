from django.utils import timezone
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import Invoice, LessonCreditLedger, Payment, StudentSubscription, SubscriptionPlan
from .services import create_invoice, create_subscription, record_payment, subscription_balance


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            "id",
            "name",
            "billing_type",
            "price",
            "currency",
            "lesson_limit",
            "duration_days",
            "is_active",
        ]

    def validate(self, attrs):
        billing_type = attrs.get("billing_type", getattr(self.instance, "billing_type", None))
        lesson_limit = attrs.get("lesson_limit", getattr(self.instance, "lesson_limit", None))
        if billing_type == SubscriptionPlan.BillingType.LESSONS and not lesson_limit:
            raise serializers.ValidationError(
                {"lesson_limit": "Lesson packages require a positive lesson limit."}
            )
        return attrs


class StudentSubscriptionSerializer(serializers.ModelSerializer):
    remaining_lessons = serializers.SerializerMethodField()

    class Meta:
        model = StudentSubscription
        fields = [
            "id",
            "student",
            "plan",
            "starts_on",
            "ends_on",
            "total_lessons",
            "remaining_lessons",
            "status",
            "created_at",
        ]
        read_only_fields = ["ends_on", "remaining_lessons", "created_at"]

    @extend_schema_field(serializers.IntegerField(allow_null=True))
    def get_remaining_lessons(self, obj):
        return subscription_balance(obj) if obj.total_lessons is not None else None

    def create(self, validated_data):
        request = self.context["request"]
        validated_data.pop("tenant", None)
        return create_subscription(tenant=request.tenant, **validated_data)

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        student = attrs.get("student", getattr(self.instance, "student", None))
        plan = attrs.get("plan", getattr(self.instance, "plan", None))
        if student and student.tenant_id != tenant.id:
            raise serializers.ValidationError({"student": "Student belongs to another tenant."})
        if plan and plan.tenant_id != tenant.id:
            raise serializers.ValidationError({"plan": "Plan belongs to another tenant."})
        return attrs


class InvoiceSerializer(serializers.ModelSerializer):
    balance = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)

    class Meta:
        model = Invoice
        fields = [
            "id",
            "number",
            "student",
            "subscription",
            "amount",
            "paid_amount",
            "balance",
            "currency",
            "due_at",
            "status",
            "description",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "number",
            "paid_amount",
            "currency",
            "status",
            "created_at",
            "updated_at",
        ]

    def create(self, validated_data):
        request = self.context["request"]
        validated_data.pop("tenant", None)
        return create_invoice(tenant=request.tenant, **validated_data)

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        student = attrs.get("student", getattr(self.instance, "student", None))
        subscription = attrs.get("subscription", getattr(self.instance, "subscription", None))
        if student and student.tenant_id != tenant.id:
            raise serializers.ValidationError({"student": "Student belongs to another tenant."})
        if subscription and subscription.tenant_id != tenant.id:
            raise serializers.ValidationError(
                {"subscription": "Subscription belongs to another tenant."}
            )
        if subscription and student and subscription.student_id != student.id:
            raise serializers.ValidationError(
                {"subscription": "Subscription belongs to another student."}
            )
        return attrs


class PaymentSerializer(serializers.ModelSerializer):
    paid_at = serializers.DateTimeField(default=timezone.now)

    class Meta:
        model = Payment
        fields = [
            "id",
            "invoice",
            "amount",
            "method",
            "status",
            "external_id",
            "idempotency_key",
            "paid_at",
            "note",
            "created_at",
        ]
        read_only_fields = ["status", "external_id", "created_at"]

    def create(self, validated_data):
        request = self.context["request"]
        validated_data.pop("tenant", None)
        return record_payment(
            tenant=request.tenant,
            actor=request.user,
            request=request,
            **validated_data,
        )

    def validate(self, attrs):
        invoice = attrs.get("invoice")
        if invoice and invoice.tenant_id != self.context["request"].tenant.id:
            raise serializers.ValidationError({"invoice": "Invoice belongs to another tenant."})
        return attrs


class LessonCreditLedgerSerializer(serializers.ModelSerializer):
    class Meta:
        model = LessonCreditLedger
        fields = [
            "id",
            "subscription",
            "attendance",
            "kind",
            "amount",
            "source_key",
            "note",
            "created_at",
        ]


class PaymentWebhookSerializer(serializers.Serializer):
    external_id = serializers.CharField(max_length=150)
    event = serializers.CharField(required=False)
    data = serializers.JSONField(required=False)


class PaymentWebhookResponseSerializer(serializers.Serializer):
    event_id = serializers.UUIDField()
    created = serializers.BooleanField()
