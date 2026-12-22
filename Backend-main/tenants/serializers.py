import re
from datetime import date

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from core.files import signed_file_url
from users.models import User, normalize_phone
from users.serializers import UserSerializer

from .entitlements import (
    FEATURE_APP,
    FEATURE_CRM,
    license_today,
    resolve_tenant_license_status,
    tenant_has_feature,
)
from .models import NON_STAFF_ROLES, Membership, PlatformPlan, SalaryRecord, Tenant, TenantDocument
from .services import provision_center, update_center


def slugify_code(value):
    from django.utils.text import slugify

    code = slugify(value or "", allow_unicode=False).lower().replace("_", "-")
    if not code:
        raise serializers.ValidationError("Код тарифа обязателен (латиница, например premium).")
    return code[:40]


def validate_platform_plan_code(value):
    code = slugify_code(value)
    if not PlatformPlan.objects.filter(code=code, is_active=True).exists():
        if PlatformPlan.objects.exists():
            raise serializers.ValidationError(f"Тариф «{code}» не найден или отключён.")
    return code


class PlatformPlanSerializer(serializers.ModelSerializer):
    centers_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = PlatformPlan
        fields = [
            "id",
            "code",
            "name",
            "description",
            "default_monthly_price",
            "default_billing_cycle",
            "duration_days",
            "is_trial",
            "includes_crm",
            "includes_app",
            "is_active",
            "sort_order",
            "centers_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at", "centers_count"]

    def validate_code(self, value):
        code = slugify_code(value)
        qs = PlatformPlan.objects.filter(code=code)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Такой код тарифа уже есть.")
        return code


class StaffSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    class Meta:
        model = Membership
        fields = [
            "id",
            "role",
            "is_active",
            "user",
            "position",
            "hired_on",
            "payment_type",
            "salary_rate",
            "salary_paid_month",
            "last_payout_at",
            "last_payout_amount",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]

    def validate(self, attrs):
        instance = self.instance
        if instance is None:
            return attrs
        request = self.context.get("request")
        actor = getattr(request, "membership", None)
        new_role = attrs.get("role", instance.role)
        new_active = attrs.get("is_active", instance.is_active)
        if new_role in NON_STAFF_ROLES:
            raise serializers.ValidationError({"role": "Сотрудника нельзя сделать учеником или родителем."})
        changes_access = new_role != instance.role or new_active != instance.is_active
        if changes_access and actor is not None and actor.id == instance.id:
            raise serializers.ValidationError(
                {"role": "Нельзя менять собственную роль или статус."}
            )
        loses_owner = instance.role == Membership.Role.OWNER and instance.is_active and (
            new_role != Membership.Role.OWNER or not new_active
        )
        if loses_owner:
            other_owners = Membership.objects.filter(
                tenant=instance.tenant, role=Membership.Role.OWNER, is_active=True
            ).exclude(pk=instance.pk)
            if not other_owners.exists():
                raise serializers.ValidationError(
                    {"role": "В центре должен остаться хотя бы один активный владелец."}
                )
        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        membership = getattr(request, "membership", None)
        role = getattr(membership, "role", None)
        # Teachers/admins must not see payroll fields on staff payloads.
        if role not in (Membership.Role.OWNER, Membership.Role.ACCOUNTANT):
            for key in (
                "payment_type",
                "salary_rate",
                "salary_paid_month",
                "last_payout_at",
                "last_payout_amount",
            ):
                data.pop(key, None)
        return data


class StaffCreateSerializer(serializers.Serializer):
    email = serializers.EmailField(required=False, allow_blank=True)
    phone = serializers.CharField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    first_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    last_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    role = serializers.ChoiceField(
        choices=[
            choice for choice in Membership.Role.choices if choice[0] not in NON_STAFF_ROLES
        ]
    )
    position = serializers.CharField(required=False, allow_blank=True, max_length=150)
    hired_on = serializers.DateField(required=False, allow_null=True)
    payment_type = serializers.CharField(required=False, allow_blank=True, max_length=20)

    def validate_payment_type(self, value):
        if value and value not in dict(Membership.PaymentType.choices):
            raise serializers.ValidationError("Unsupported payment type.")
        return value

    salary_rate = serializers.DecimalField(
        max_digits=14, decimal_places=2, required=False, default=0
    )

    def validate(self, attrs):
        email = (attrs.get("email") or "").strip().lower() or None
        phone = normalize_phone(attrs.get("phone"))
        if not email and not phone:
            raise serializers.ValidationError("Email or phone is required.")
        attrs["email"] = email
        attrs["phone"] = phone

        request = self.context.get("request")
        membership = getattr(request, "membership", None)
        if membership and getattr(membership, "role", None) == Membership.Role.ADMIN:
            if attrs.get("role") != Membership.Role.TEACHER:
                raise serializers.ValidationError(
                    {"role": "Администратор может добавлять только преподавателей."}
                )
            for field in ("payment_type", "salary_rate", "hired_on"):
                attrs.pop(field, None)

        return attrs

    def create(self, validated_data):
        tenant = self.context["request"].tenant
        email = validated_data.get("email")
        phone = validated_data.get("phone")
        user = None
        if email:
            user = User.objects.filter(email=email).first()
        if user is None and phone:
            user = User.objects.filter(phone=phone).first()
        if user is not None and (
            user.is_superuser
            or user.is_staff
            # A student's or parent's login (here or in another centre) never becomes staff by a
            # typed contact.
            or Membership.objects.filter(user=user, role__in=NON_STAFF_ROLES).exists()
        ):
            # Platform accounts are never attached to a centre from the outside.
            raise serializers.ValidationError({"email": "Этот контакт нельзя добавить."})
        if user is None:
            password = validated_data.get("password")
            if not password:
                raise serializers.ValidationError(
                    {"password": "Password is required for a new user."}
                )
            try:
                validate_password(password)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"password": list(exc.messages)}) from None
            user = User.objects.create_user(
                email=email,
                phone=phone,
                password=password,
                first_name=validated_data.get("first_name") or "",
                last_name=validated_data.get("last_name") or "",
                # The owner/admin chose this password for them: they replace it at first sign-in.
                must_change_password=True,
            )
        membership, created = Membership.objects.get_or_create(
            tenant=tenant,
            user=user,
            defaults={"role": validated_data["role"], "is_active": True},
        )
        if not created:
            raise serializers.ValidationError({"user": "Already a member of this tenant."})
        updates = {}
        for field in ("position", "hired_on", "payment_type", "salary_rate"):
            if field in validated_data:
                updates[field] = validated_data[field]
        if updates:
            for key, value in updates.items():
                setattr(membership, key, value)
            membership.save(update_fields=[*updates.keys(), "updated_at"])
        return membership


def normalize_salary_period(value):
    if isinstance(value, date):
        return value.replace(day=1)
    if isinstance(value, str):
        raw = value.strip()
        if len(raw) == 7:
            raw = f"{raw}-01"
        parsed = date.fromisoformat(raw[:10])
        return parsed.replace(day=1)
    raise serializers.ValidationError("Invalid period format. Use YYYY-MM or YYYY-MM-DD.")


def sync_membership_monthly_payroll(membership, record):
    today = timezone.localdate()
    if record.period.year != today.year or record.period.month != today.month:
        return
    membership.salary_paid_month = record.paid_amount
    if record.status == SalaryRecord.Status.PAID and record.paid_at:
        membership.last_payout_at = record.paid_at
        membership.last_payout_amount = record.paid_amount
    membership.save(
        update_fields=[
            "salary_paid_month",
            "last_payout_at",
            "last_payout_amount",
            "updated_at",
        ]
    )


class SalaryRecordSerializer(serializers.ModelSerializer):
    staff_name = serializers.SerializerMethodField()
    staff_role = serializers.CharField(source="membership.role", read_only=True)
    hired_on = serializers.DateField(source="membership.hired_on", read_only=True)

    class Meta:
        model = SalaryRecord
        fields = [
            "id",
            "membership",
            "staff_name",
            "staff_role",
            "hired_on",
            "period",
            "accrued_amount",
            "paid_amount",
            "paid_at",
            "status",
            "notes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "created_at",
            "updated_at",
            "staff_name",
            "staff_role",
            "hired_on",
        ]

    def get_staff_name(self, obj) -> str:
        user = obj.membership.user
        name = user.get_full_name()
        return name or user.email or str(user.id)

    def validate_period(self, value):
        return normalize_salary_period(value)

    def validate_membership(self, membership):
        tenant = self.context["request"].tenant
        if membership.tenant_id != tenant.id:
            raise serializers.ValidationError("Staff member not found in this tenant.")
        if membership.role in NON_STAFF_ROLES:
            raise serializers.ValidationError("Cannot assign salary to a student or parent.")
        return membership

    def validate(self, attrs):
        status_value = attrs.get("status")
        if status_value is None and self.instance:
            status_value = self.instance.status
        if status_value is None:
            status_value = SalaryRecord.Status.UNPAID

        paid_amount = attrs.get("paid_amount")
        if paid_amount is None:
            paid_amount = self.instance.paid_amount if self.instance else 0

        if status_value == SalaryRecord.Status.PAID:
            if paid_amount <= 0:
                raise serializers.ValidationError(
                    {"paid_amount": "Укажите сумму выплаты больше нуля."}
                )
            if attrs.get("paid_at") is None and (
                not self.instance or self.instance.paid_at is None
            ):
                attrs["paid_at"] = timezone.now()
        elif status_value == SalaryRecord.Status.UNPAID:
            attrs["paid_amount"] = 0
            attrs["paid_at"] = None
        return attrs

    def create(self, validated_data):
        tenant = self.context["request"].tenant
        record = SalaryRecord.objects.create(tenant=tenant, **validated_data)
        sync_membership_monthly_payroll(record.membership, record)
        return record

    def update(self, instance, validated_data):
        record = super().update(instance, validated_data)
        sync_membership_monthly_payroll(record.membership, record)
        return record


def validate_owner_password(value):
    try:
        validate_password(value)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(list(exc.messages)) from None
    return value


class PlatformOwnerSerializer(serializers.Serializer):
    email = serializers.EmailField(allow_null=True, required=False)
    phone = serializers.CharField(allow_null=True, required=False)
    name = serializers.CharField(allow_blank=True)


class PlatformDocumentSerializer(serializers.ModelSerializer):
    # A signed short-lived link: contracts and passports have no public address.
    file = serializers.SerializerMethodField()

    def get_file(self, obj) -> str | None:
        return signed_file_url(obj, request=self.context.get("request"))

    class Meta:
        model = TenantDocument
        fields = ["id", "kind", "title", "file", "original_name", "created_at"]
        read_only_fields = fields


class PlatformTenantSerializer(serializers.ModelSerializer):
    owner = PlatformOwnerSerializer(read_only=True)
    staff_count = serializers.IntegerField(read_only=True)
    student_count = serializers.IntegerField(read_only=True)
    license_status = serializers.CharField(read_only=True)
    documents = PlatformDocumentSerializer(many=True, read_only=True)

    class Meta:
        model = Tenant
        fields = [
            "id",
            "name",
            "slug",
            "timezone",
            "currency",
            "language",
            "is_active",
            "plan",
            "billing_cycle",
            "monthly_price",
            "licensed_from",
            "licensed_until",
            "includes_crm",
            "includes_app",
            "license_status",
            "legal_name",
            "legal_address",
            "city",
            "contact_phone",
            "stir",
            "director_name",
            "contract_number",
            "contract_signed_on",
            "notes",
            "created_at",
            "owner",
            "staff_count",
            "student_count",
            "documents",
        ]
        read_only_fields = [
            "id",
            "slug",
            "created_at",
            "owner",
            "staff_count",
            "student_count",
            "license_status",
            "documents",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["license_status"] = instance.license_status
        data.pop("owner_password", None)
        owners = getattr(instance, "active_owners", None)
        if owners is None:
            owners = Membership.objects.filter(
                tenant=instance, role=Membership.Role.OWNER, is_active=True
            ).select_related("user")[:1]
        owner = owners[0] if owners else None
        if owner:
            data["owner"] = {
                "email": owner.user.email,
                "phone": owner.user.phone,
                "name": owner.user.get_full_name(),
            }
        else:
            data["owner"] = None
        return data


class PlatformTenantCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=200)
    slug = serializers.SlugField(required=False, allow_blank=True, max_length=80)
    owner_email = serializers.EmailField(required=False, allow_blank=True)
    owner_phone = serializers.CharField(required=False, allow_blank=True)
    owner_password = serializers.CharField(write_only=True, min_length=8)
    owner_first_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    owner_last_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    plan = serializers.CharField(required=False, max_length=40)
    billing_cycle = serializers.ChoiceField(choices=Tenant.BillingCycle.choices, required=False)
    monthly_price = serializers.DecimalField(max_digits=14, decimal_places=2, required=False)
    licensed_from = serializers.DateField(required=False)
    licensed_until = serializers.DateField(required=False)
    includes_crm = serializers.BooleanField(required=False, default=True)
    includes_app = serializers.BooleanField(required=False, default=True)
    legal_name = serializers.CharField(required=False, allow_blank=True, max_length=255)
    legal_address = serializers.CharField(required=False, allow_blank=True, max_length=500)
    city = serializers.CharField(required=False, allow_blank=True, max_length=120)
    contact_phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    stir = serializers.CharField(required=False, allow_blank=True, max_length=20)
    director_name = serializers.CharField(required=False, allow_blank=True, max_length=200)
    contract_number = serializers.CharField(required=False, allow_blank=True, max_length=80)
    contract_signed_on = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    contract_file = serializers.FileField(required=False, allow_null=True)
    license_file = serializers.FileField(required=False, allow_null=True)
    passport_file = serializers.FileField(required=False, allow_null=True)
    other_file = serializers.FileField(required=False, allow_null=True)

    def validate_plan(self, value):
        return validate_platform_plan_code(value) if value else value

    def validate_owner_password(self, value):
        return validate_owner_password(value)

    def validate(self, attrs):
        licensed_from = attrs.get("licensed_from")
        licensed_until = attrs.get("licensed_until")
        if licensed_from and licensed_until and licensed_until < licensed_from:
            raise serializers.ValidationError(
                {"licensed_until": "Дата окончания не может быть раньше даты начала."}
            )
        return attrs

    def create(self, validated_data):
        documents = []
        mapping = [
            ("contract_file", TenantDocument.Kind.CONTRACT, "Договор"),
            ("license_file", TenantDocument.Kind.LICENSE, "Лицензия"),
            ("passport_file", TenantDocument.Kind.PASSPORT, "Паспорт / доверенность"),
            ("other_file", TenantDocument.Kind.OTHER, "Доп. документ"),
        ]
        for field_name, kind, title in mapping:
            uploaded = validated_data.pop(field_name, None)
            if uploaded:
                documents.append({"kind": kind, "title": title, "file": uploaded})

        tenant, user, password = provision_center(
            name=validated_data["name"],
            slug=validated_data.get("slug") or None,
            owner_email=validated_data.get("owner_email"),
            owner_phone=validated_data.get("owner_phone"),
            owner_password=validated_data["owner_password"],
            owner_first_name=validated_data.get("owner_first_name") or "",
            owner_last_name=validated_data.get("owner_last_name") or "",
            plan=validated_data.get("plan") or Tenant.Plan.BUSINESS,
            billing_cycle=validated_data.get("billing_cycle") or Tenant.BillingCycle.YEARLY,
            monthly_price=validated_data.get("monthly_price") or 0,
            licensed_from=validated_data.get("licensed_from"),
            licensed_until=validated_data.get("licensed_until"),
            includes_crm=validated_data.get("includes_crm", True),
            includes_app=validated_data.get("includes_app", True),
            legal_name=validated_data.get("legal_name") or "",
            legal_address=validated_data.get("legal_address") or "",
            city=validated_data.get("city") or "",
            contact_phone=validated_data.get("contact_phone") or "",
            stir=validated_data.get("stir") or "",
            director_name=validated_data.get("director_name") or "",
            contract_number=validated_data.get("contract_number") or "",
            contract_signed_on=validated_data.get("contract_signed_on"),
            notes=validated_data.get("notes") or "",
            documents=documents,
        )
        # Never attach plaintext password to the tenant instance or API response.
        del password
        tenant.staff_count = 1
        tenant.student_count = 0
        return tenant


class PlatformTenantUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(required=False, max_length=200)
    slug = serializers.SlugField(required=False, allow_blank=True, max_length=80)
    owner_email = serializers.EmailField(required=False, allow_blank=True)
    owner_phone = serializers.CharField(required=False, allow_blank=True)
    owner_password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    owner_first_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    owner_last_name = serializers.CharField(required=False, allow_blank=True, max_length=150)
    plan = serializers.CharField(required=False, max_length=40)
    billing_cycle = serializers.ChoiceField(choices=Tenant.BillingCycle.choices, required=False)
    monthly_price = serializers.DecimalField(max_digits=14, decimal_places=2, required=False)
    licensed_from = serializers.DateField(required=False, allow_null=True)
    licensed_until = serializers.DateField(required=False, allow_null=True)
    includes_crm = serializers.BooleanField(required=False)
    includes_app = serializers.BooleanField(required=False)
    is_active = serializers.BooleanField(required=False)
    legal_name = serializers.CharField(required=False, allow_blank=True, max_length=255)
    legal_address = serializers.CharField(required=False, allow_blank=True, max_length=500)
    city = serializers.CharField(required=False, allow_blank=True, max_length=120)
    contact_phone = serializers.CharField(required=False, allow_blank=True, max_length=32)
    stir = serializers.CharField(required=False, allow_blank=True, max_length=20)
    director_name = serializers.CharField(required=False, allow_blank=True, max_length=200)
    contract_number = serializers.CharField(required=False, allow_blank=True, max_length=80)
    contract_signed_on = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_blank=True)
    contract_file = serializers.FileField(required=False, allow_null=True)
    license_file = serializers.FileField(required=False, allow_null=True)
    passport_file = serializers.FileField(required=False, allow_null=True)
    other_file = serializers.FileField(required=False, allow_null=True)
    delete_document_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=True,
    )

    def validate_plan(self, value):
        # A centre stays on a plan that was later switched off: only a new choice is checked.
        if not value or (self.instance is not None and value == self.instance.plan):
            return value
        return validate_platform_plan_code(value)

    def validate_owner_password(self, value):
        return validate_owner_password(value) if value else None

    def validate(self, attrs):
        instance = getattr(self, "instance", None)
        licensed_from = (
            attrs["licensed_from"]
            if "licensed_from" in attrs
            else (instance.licensed_from if instance is not None else None)
        )
        licensed_until = (
            attrs["licensed_until"]
            if "licensed_until" in attrs
            else (instance.licensed_until if instance is not None else None)
        )
        if licensed_from and licensed_until and licensed_until < licensed_from:
            raise serializers.ValidationError(
                {"licensed_until": "Дата окончания не может быть раньше даты начала."}
            )
        return attrs

    def to_internal_value(self, data):
        mutable = data.copy() if hasattr(data, "copy") else dict(data)
        raw = mutable.get("delete_document_ids")
        if isinstance(raw, str) and raw.strip():
            import json

            try:
                mutable["delete_document_ids"] = json.loads(raw)
            except json.JSONDecodeError:
                mutable["delete_document_ids"] = [
                    item.strip() for item in raw.split(",") if item.strip()
                ]
        return super().to_internal_value(mutable)

    def update(self, instance, validated_data):
        documents = []
        mapping = [
            ("contract_file", TenantDocument.Kind.CONTRACT, "Договор"),
            ("license_file", TenantDocument.Kind.LICENSE, "Лицензия"),
            ("passport_file", TenantDocument.Kind.PASSPORT, "Паспорт / доверенность"),
            ("other_file", TenantDocument.Kind.OTHER, "Доп. документ"),
        ]
        for field_name, kind, title in mapping:
            uploaded = validated_data.pop(field_name, None)
            if uploaded:
                documents.append({"kind": kind, "title": title, "file": uploaded})

        delete_document_ids = validated_data.pop("delete_document_ids", None)
        password = validated_data.pop("owner_password", None)
        if password == "":
            password = None

        return update_center(
            instance,
            owner_password=password,
            documents=documents,
            delete_document_ids=delete_document_ids,
            **validated_data,
        )


class PlatformStudentSubscriptionSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    plan_name = serializers.CharField()
    billing_type = serializers.CharField()
    status = serializers.CharField()
    starts_on = serializers.DateField()
    ends_on = serializers.DateField()
    total_lessons = serializers.IntegerField(allow_null=True)
    remaining_lessons = serializers.IntegerField(allow_null=True)


class PlatformStudentSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone = serializers.CharField(allow_null=True)
    email = serializers.CharField()
    status = serializers.CharField()
    tenant_id = serializers.UUIDField()
    tenant_name = serializers.CharField()
    subscription_count = serializers.IntegerField()
    active_subscription_count = serializers.IntegerField()
    active_until = serializers.DateField(allow_null=True)
    subscriptions = PlatformStudentSubscriptionSerializer(many=True)

    def to_representation(self, instance):
        subscriptions = []
        active_until = None
        for item in instance.subscriptions.all():
            remaining = None
            if item.total_lessons is not None:
                remaining = getattr(item, "remaining_lessons", None)
                if remaining is None:
                    remaining = 0
            subscriptions.append(
                {
                    "id": item.id,
                    "plan_name": item.plan.name,
                    "billing_type": item.plan.billing_type,
                    "status": item.status,
                    "starts_on": item.starts_on,
                    "ends_on": item.ends_on,
                    "total_lessons": item.total_lessons,
                    "remaining_lessons": remaining,
                }
            )
            if item.status == "active" and (active_until is None or item.ends_on > active_until):
                active_until = item.ends_on
        return {
            "id": instance.id,
            "full_name": instance.full_name,
            "phone": instance.phone,
            "email": instance.email,
            "status": instance.status,
            "tenant_id": instance.tenant_id,
            "tenant_name": instance.tenant.name,
            "subscription_count": getattr(instance, "subscription_count", len(subscriptions)),
            "active_subscription_count": getattr(
                instance,
                "active_subscription_count",
                sum(1 for item in subscriptions if item["status"] == "active"),
            ),
            "active_until": active_until,
            "subscriptions": subscriptions,
        }


class TenantSettingsSerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    center_settings = serializers.JSONField(required=False)
    integrations = serializers.SerializerMethodField()
    role_overview = serializers.SerializerMethodField()
    subscription = serializers.SerializerMethodField()
    documents = serializers.SerializerMethodField()
    owner = serializers.SerializerMethodField()
    usage = serializers.SerializerMethodField()

    class Meta:
        model = Tenant
        fields = [
            "id",
            "name",
            "slug",
            "short_name",
            "description",
            "timezone",
            "currency",
            "language",
            "logo",
            "logo_url",
            "primary_color",
            "secondary_color",
            "contact_phone",
            "contact_phone_secondary",
            "contact_email",
            "telegram",
            "website",
            "legal_name",
            "legal_address",
            "city",
            "stir",
            "director_name",
            "contract_number",
            "contract_signed_on",
            "center_settings",
            "integrations",
            "role_overview",
            "subscription",
            "documents",
            "owner",
            "usage",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "slug",
            "logo_url",
            "integrations",
            "role_overview",
            "subscription",
            "documents",
            "owner",
            "usage",
            "updated_at",
        ]
        extra_kwargs = {"logo": {"required": False, "allow_null": True, "write_only": True}}

    def validate_logo(self, value):
        """Logo is shown to everyone: only real PNG/JPG/WEBP images (never SVG or HTML)."""
        if not value:
            return value
        from homework.validators import validate_upload

        try:
            validate_upload(
                value, extensions={".png", ".jpg", ".jpeg", ".webp"}, max_size=2 * 1024 * 1024
            )
        except serializers.ValidationError as exc:
            raise serializers.ValidationError(exc.detail.get("file", exc.detail)) from exc
        return value

    def get_logo_url(self, obj) -> str | None:
        return signed_file_url(obj, "logo", request=self.context.get("request"))

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_subscription(self, obj):
        plan = PlatformPlan.objects.filter(code=obj.plan).first()
        status = resolve_tenant_license_status(obj)
        days_left = None
        if obj.licensed_until:
            days_left = (obj.licensed_until - license_today()).days
        if status == "active" and days_left is not None and 0 <= days_left <= 14:
            display_status = "expiring_soon"
        else:
            display_status = status

        features = [
            {
                "key": "crm",
                "label": "CRM",
                "included": tenant_has_feature(obj, FEATURE_CRM),
            },
            {
                "key": "app",
                "label": "Мобильное приложение",
                "included": tenant_has_feature(obj, FEATURE_APP),
            },
        ]

        return {
            "plan_code": obj.plan,
            "plan_name": plan.name if plan else obj.plan,
            "plan_description": plan.description if plan else "",
            "is_trial": bool(plan.is_trial) if plan else obj.plan == Tenant.Plan.TRIAL,
            "status": display_status,
            "license_status": status,
            "monthly_price": str(obj.monthly_price),
            "billing_cycle": obj.billing_cycle,
            "licensed_from": obj.licensed_from,
            "licensed_until": obj.licensed_until,
            "next_payment_date": obj.licensed_until,
            "days_left": days_left,
            "includes_crm": obj.includes_crm,
            "includes_app": obj.includes_app,
            "features": features,
            "can_change_plan": False,
            "payment_history": [],
        }

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_documents(self, obj):
        kind_labels = dict(TenantDocument.Kind.choices)
        rows = []
        for doc in obj.documents.all():
            rows.append(
                {
                    "id": str(doc.id),
                    "kind": doc.kind,
                    "kind_label": kind_labels.get(doc.kind, doc.kind),
                    "title": doc.title
                    or doc.original_name
                    or kind_labels.get(doc.kind, "Документ"),
                    "number": "",
                    "created_at": doc.created_at,
                    "file_url": signed_file_url(doc, request=self.context.get("request")),
                    "original_name": doc.original_name,
                }
            )
        return rows

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_owner(self, obj):
        membership = (
            Membership.objects.filter(tenant=obj, role=Membership.Role.OWNER, is_active=True)
            .select_related("user")
            .first()
        )
        if not membership:
            return None
        user = membership.user
        return {
            "name": user.get_full_name() or user.email or user.phone or "—",
            "email": user.email or "",
            "phone": user.phone or "",
            "role": membership.role,
            "is_active": membership.is_active and user.is_active,
        }

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_usage(self, obj):
        from students.models import Student

        students = Student.objects.filter(tenant=obj, status=Student.Status.ACTIVE).count()
        staff = (
            Membership.objects.filter(tenant=obj, is_active=True)
            .exclude(role__in=NON_STAFF_ROLES)
            .count()
        )
        return {
            "students": {"count": students, "limit": None},
            "staff": {"count": staff, "limit": None},
        }

    @extend_schema_field(OpenApiTypes.OBJECT)
    def get_integrations(self, obj):
        from django.conf import settings as django_settings

        return {
            "telegram": {
                "key": "telegram",
                "label": "Telegram",
                "configured": bool(getattr(django_settings, "TELEGRAM_BOT_TOKEN", "")),
            },
            "fcm": {
                "key": "fcm",
                "label": "Firebase Push",
                "configured": bool(
                    getattr(django_settings, "FCM_SERVER_KEY", "")
                    or getattr(django_settings, "FIREBASE_CREDENTIALS_PATH", "")
                ),
            },
            "email": {
                "key": "email",
                "label": "Email",
                "configured": bool(getattr(django_settings, "EMAIL_HOST", "")),
            },
        }

    @extend_schema_field(serializers.ListField(child=serializers.DictField()))
    def get_role_overview(self, obj):
        return [
            {
                "role": "owner",
                "label": "Владелец",
                "can_manage_students": True,
                "can_manage_crm": True,
                "can_manage_billing": True,
                "can_send_notifications": True,
                "can_edit_attendance": True,
                "can_manage_staff": True,
                "can_manage_settings": True,
            },
            {
                "role": "admin",
                "label": "Админ",
                "can_manage_students": True,
                "can_manage_crm": True,
                "can_manage_billing": True,
                "can_send_notifications": True,
                "can_edit_attendance": True,
                "can_manage_staff": True,
                "can_manage_settings": True,
            },
            {
                "role": "accountant",
                "label": "Бухгалтер",
                "can_manage_students": True,
                "can_manage_crm": False,
                "can_manage_billing": True,
                "can_send_notifications": False,
                "can_edit_attendance": False,
                "can_manage_staff": False,
                "can_manage_settings": False,
            },
            {
                "role": "teacher",
                "label": "Преподаватель",
                "can_manage_students": True,
                "can_manage_crm": False,
                "can_manage_billing": False,
                "can_send_notifications": False,
                "can_edit_attendance": True,
                "can_manage_staff": False,
                "can_manage_settings": False,
            },
        ]

    def validate_primary_color(self, value):
        return self._validate_hex_color(value)

    def validate_secondary_color(self, value):
        return self._validate_hex_color(value)

    def _validate_hex_color(self, value):
        if not value:
            return value or ""
        value = str(value).strip()
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", value):
            raise serializers.ValidationError("Цвет должен быть в формате #RRGGBB.")
        return value.lower()

    def validate_center_settings(self, value):
        from .settings_defaults import merge_center_settings

        if value is None:
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("Некорректный формат настроек.")
        return merge_center_settings(value)

    def to_representation(self, instance):
        request = self.context.get("request")
        membership = getattr(request, "membership", None) if request else None
        role = getattr(membership, "role", None) if membership else None
        # Only the owner sees the contract, documents, owner contacts and Yagona pricing.
        if role in (Membership.Role.ADMIN, Membership.Role.TEACHER, Membership.Role.ACCOUNTANT):
            from .settings_defaults import merge_center_settings

            reduced = {
                "id": str(instance.id),
                "name": instance.name,
                "slug": instance.slug,
                "short_name": instance.short_name or "",
                "description": instance.description or "",
                "timezone": instance.timezone,
                "currency": instance.currency,
                "language": instance.language,
                "contact_phone": instance.contact_phone or "",
                "contact_phone_secondary": instance.contact_phone_secondary or "",
                "contact_email": instance.contact_email or "",
                "telegram": instance.telegram or "",
                "website": instance.website or "",
                "legal_address": instance.legal_address or "",
                "city": instance.city or "",
                "center_settings": merge_center_settings(instance.center_settings),
                "logo_url": self.get_logo_url(instance),
                "updated_at": instance.updated_at,
            }
            if role == Membership.Role.ACCOUNTANT:
                # Needed on financial documents.
                reduced["legal_name"] = instance.legal_name or ""
                reduced["stir"] = instance.stir or ""
            return reduced

        from .settings_defaults import merge_center_settings

        data = super().to_representation(instance)
        data["center_settings"] = merge_center_settings(instance.center_settings)
        return data

    def update(self, instance, validated_data):
        from .settings_defaults import (
            ADMIN_ALLOWED_TENANT_FIELDS,
            DEFAULT_CENTER_SETTINGS,
            OWNER_ONLY_TENANT_FIELDS,
            merge_center_settings,
        )

        request = self.context.get("request")
        membership = getattr(request, "membership", None) if request else None
        is_admin = bool(membership and getattr(membership, "role", None) == Membership.Role.ADMIN)

        if is_admin:
            attempted = set(getattr(self, "initial_data", {}) or {})
            blocked = attempted & OWNER_ONLY_TENANT_FIELDS
            if blocked:
                raise serializers.ValidationError(
                    {field: "Недостаточно прав для изменения." for field in sorted(blocked)}
                )
            validated_data = {
                key: value
                for key, value in validated_data.items()
                if key in ADMIN_ALLOWED_TENANT_FIELDS
            }

        settings_patch = validated_data.pop("center_settings", None)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        if settings_patch is not None:
            current = merge_center_settings(instance.center_settings)
            incoming = merge_center_settings(settings_patch)
            raw = self.initial_data.get("center_settings")
            if isinstance(raw, dict):
                merged = current
                for section in DEFAULT_CENTER_SETTINGS:
                    if section in raw and isinstance(raw[section], dict):
                        merged[section] = incoming[section]
                instance.center_settings = merged
            else:
                instance.center_settings = incoming
        instance.save()
        return instance
