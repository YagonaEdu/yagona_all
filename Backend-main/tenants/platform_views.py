from decimal import Decimal

from django.db import transaction
from django.db.models import (
    BooleanField,
    Count,
    IntegerField,
    OuterRef,
    Prefetch,
    Q,
    Subquery,
    Sum,
    Value,
)
from django.db.models.functions import Coalesce
from django.utils import timezone
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from audit.models import PlatformLog, record_platform
from billing.models import StudentSubscription
from core.permissions import IsPlatformAdmin
from students.models import Student

from .models import NON_STAFF_ROLES, Membership, PlatformPlan, Tenant
from .serializers import (
    PlatformPlanSerializer,
    PlatformStudentSerializer,
    PlatformTenantCreateSerializer,
    PlatformTenantSerializer,
    PlatformTenantUpdateSerializer,
)


class PlatformPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = "page_size"
    max_page_size = 500


LOGGED_TENANT_FIELDS = (
    "name",
    "slug",
    "is_active",
    "plan",
    "billing_cycle",
    "monthly_price",
    "licensed_from",
    "licensed_until",
    "includes_crm",
    "includes_app",
    "legal_name",
    "legal_address",
    "city",
    "contact_phone",
    "stir",
    "director_name",
    "contract_number",
    "contract_signed_on",
    "notes",
)


def _plain(value):
    if isinstance(value, Decimal):
        return f"{value:.2f}"
    return value if value is None or isinstance(value, bool | int | str) else str(value)


def _snapshot(tenant):
    data = {name: _plain(getattr(tenant, name)) for name in LOGGED_TENANT_FIELDS}
    owner = (
        Membership.objects.filter(tenant=tenant, role=Membership.Role.OWNER, is_active=True)
        .select_related("user")
        .first()
    )
    data["owner_email"] = owner.user.email if owner else None
    data["owner_phone"] = owner.user.phone if owner else None
    data["owner_name"] = owner.user.get_full_name() if owner else None
    return data


def _diff(before, after):
    return {key: [before[key], after[key]] for key in after if before[key] != after[key]}


class PlatformLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()
    tenant_name = serializers.CharField(source="tenant.name", default=None, read_only=True)

    class Meta:
        model = PlatformLog
        fields = [
            "id",
            "created_at",
            "actor_label",
            "actor_name",
            "action",
            "tenant",
            "tenant_name",
            "target",
            "changes",
            "ip_address",
            "user_agent",
        ]

    def get_actor_name(self, obj) -> str:
        return (obj.actor.get_full_name() if obj.actor else "") or obj.actor_label


class PlatformLogViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """GET platform/audit?group=auth|center|plan|ai&tenant=&search= — newest first, read only."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = PlatformLogSerializer
    pagination_class = PlatformPagination
    filter_backends = [SearchFilter]
    search_fields = ["target", "actor_label", "ip_address"]
    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        queryset = PlatformLog.objects.select_related("actor", "tenant")
        group = self.request.query_params.get("group") or ""
        if group:
            queryset = queryset.filter(action__startswith=f"{group}.")
        tenant_id = self.request.query_params.get("tenant") or ""
        if tenant_id:
            queryset = queryset.filter(tenant_id=tenant_id)
        return queryset


class PlatformPlanViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = PlatformPlanSerializer
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    pagination_class = PlatformPagination

    def get_queryset(self):
        return PlatformPlan.objects.annotate(
            centers_count=Coalesce(
                Subquery(
                    Tenant.objects.filter(plan=OuterRef("code"))
                    .order_by()
                    .values("plan")
                    .annotate(c=Count("id"))
                    .values("c")[:1],
                    output_field=IntegerField(),
                ),
                Value(0),
            )
        ).order_by("sort_order", "name")

    def _log(self, action_name, plan, changes=None):
        record_platform(
            actor=self.request.user,
            action=action_name,
            request=self.request,
            target=plan.name,
            changes=changes,
        )

    def perform_create(self, serializer):
        self._log("plan.create", serializer.save())

    def perform_update(self, serializer):
        fields = list(serializer.validated_data)
        before = {name: _plain(getattr(serializer.instance, name)) for name in fields}
        plan = serializer.save()
        changes = _diff(before, {name: _plain(getattr(plan, name)) for name in fields})
        if changes:
            self._log("plan.update", plan, changes)

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])
        self._log("plan.disable", instance)


class PlatformTenantViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    http_method_names = ["get", "post", "patch", "head", "options"]
    pagination_class = PlatformPagination

    def _annotated(self):
        trial_flag = PlatformPlan.objects.filter(code=OuterRef("plan")).values("is_trial")[:1]
        return (
            Tenant.objects.annotate(
                staff_count=Count(
                    "memberships",
                    filter=~Q(memberships__role__in=NON_STAFF_ROLES),
                    distinct=True,
                ),
                student_count=Count("student", distinct=True),
                plan_is_trial=Coalesce(
                    Subquery(trial_flag, output_field=BooleanField()),
                    Value(False),
                    output_field=BooleanField(),
                ),
            )
            .prefetch_related(
                "documents",
                Prefetch(
                    "memberships",
                    queryset=Membership.objects.filter(
                        role=Membership.Role.OWNER, is_active=True
                    ).select_related("user"),
                    to_attr="active_owners",
                ),
            )
            .order_by("name")
        )

    def get_queryset(self):
        queryset = self._annotated()
        params = getattr(self.request, "query_params", self.request.GET)
        search = (params.get("search") or "").strip()
        if search:
            owner_q = Q(
                memberships__role=Membership.Role.OWNER,
                memberships__is_active=True,
            ) & (
                Q(memberships__user__email__icontains=search)
                | Q(memberships__user__phone__icontains=search)
                | Q(memberships__user__first_name__icontains=search)
                | Q(memberships__user__last_name__icontains=search)
            )
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(slug__icontains=search)
                | Q(city__icontains=search)
                | Q(contract_number__icontains=search)
                | Q(legal_name__icontains=search)
                | Q(stir__icontains=search)
                | owner_q
            ).distinct()

        license_status = params.get("license_status")
        if license_status:
            today = timezone.localdate()
            if license_status == "suspended":
                queryset = queryset.filter(is_active=False)
            elif license_status == "expired":
                queryset = queryset.filter(is_active=True, licensed_until__lt=today)
            elif license_status == "trial":
                queryset = (
                    queryset.filter(is_active=True)
                    .filter(Q(licensed_until__isnull=True) | Q(licensed_until__gte=today))
                    .filter(Q(plan_is_trial=True) | Q(plan=Tenant.Plan.TRIAL))
                )
            elif license_status == "active":
                queryset = (
                    queryset.filter(is_active=True)
                    .filter(Q(licensed_until__isnull=True) | Q(licensed_until__gte=today))
                    .filter(plan_is_trial=False)
                    .exclude(plan=Tenant.Plan.TRIAL)
                )

        plan = params.get("plan")
        if plan:
            queryset = queryset.filter(plan=plan)

        product = params.get("product")
        if product == "full":
            queryset = queryset.filter(includes_crm=True, includes_app=True)
        elif product == "crm":
            queryset = queryset.filter(includes_crm=True)
        elif product == "app":
            queryset = queryset.filter(includes_app=True)
        elif product == "crm_only":
            queryset = queryset.filter(includes_crm=True, includes_app=False)
        elif product == "app_only":
            queryset = queryset.filter(includes_app=True, includes_crm=False)

        return queryset

    def get_serializer_class(self):
        if self.action == "create":
            return PlatformTenantCreateSerializer
        if self.action in ("update", "partial_update"):
            return PlatformTenantUpdateSerializer
        return PlatformTenantSerializer

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        before = _snapshot(instance)
        with transaction.atomic():
            tenant = serializer.save()
            changes = _diff(before, _snapshot(tenant))
            if serializer.validated_data.get("owner_password"):
                changes["owner_password"] = "changed"
            if request.data.get("delete_document_ids"):
                changes["documents"] = "deleted"
            if any(key.endswith("_file") for key in request.FILES):
                changes["documents"] = "uploaded"
            if changes:
                record_platform(
                    actor=request.user,
                    action="center.update",
                    request=request,
                    tenant=tenant,
                    changes=changes,
                )
        return Response(self._card(tenant))

    def partial_update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        return self.update(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            tenant = serializer.save()
            record_platform(
                actor=request.user, action="center.create", request=request, tenant=tenant
            )
        return Response(self._card(tenant), status=status.HTTP_201_CREATED)

    def _card(self, tenant):
        """The saved centre as the list shows it, whatever filters are in the query string."""
        row = self._annotated().get(pk=tenant.pk)
        return PlatformTenantSerializer(row, context=self.get_serializer_context()).data

    @action(detail=False, methods=["get"])
    def summary(self, request):
        today = timezone.localdate()
        trial_flag = PlatformPlan.objects.filter(code=OuterRef("plan")).values("is_trial")[:1]
        base = Tenant.objects.annotate(
            plan_is_trial=Coalesce(
                Subquery(trial_flag, output_field=BooleanField()),
                Value(False),
                output_field=BooleanField(),
            )
        )
        not_expired = Q(licensed_until__isnull=True) | Q(licensed_until__gte=today)
        is_trial_status = Q(plan_is_trial=True) | Q(plan=Tenant.Plan.TRIAL)
        aggregates = base.aggregate(
            centers=Count("id"),
            active=Count("id", filter=Q(is_active=True) & not_expired & ~is_trial_status),
            trial=Count("id", filter=Q(is_active=True) & not_expired & is_trial_status),
            expired=Count("id", filter=Q(is_active=True, licensed_until__lt=today)),
            suspended=Count("id", filter=Q(is_active=False)),
            with_crm=Count("id", filter=Q(includes_crm=True)),
            with_app=Count("id", filter=Q(includes_app=True)),
            full_pack=Count("id", filter=Q(includes_crm=True, includes_app=True)),
        )
        by_plan = {
            row["plan"]: row["c"]
            for row in Tenant.objects.values("plan").annotate(c=Count("id")).order_by()
        }
        return Response({**aggregates, "by_plan": by_plan})


class PlatformStudentViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated, IsPlatformAdmin]
    serializer_class = PlatformStudentSerializer
    pagination_class = PlatformPagination
    filter_backends = [SearchFilter]
    search_fields = ["full_name", "phone", "email", "tenant__name"]
    http_method_names = ["get", "head", "options"]

    def get_queryset(self):
        from uuid import UUID

        subscriptions = StudentSubscription.objects.select_related("plan").annotate(
            remaining_lessons=Sum("credit_entries__amount")
        )
        queryset = (
            Student.objects.select_related("tenant")
            .prefetch_related(Prefetch("subscriptions", queryset=subscriptions))
            .annotate(
                subscription_count=Count("subscriptions", distinct=True),
                active_subscription_count=Count(
                    "subscriptions",
                    filter=Q(subscriptions__status=StudentSubscription.Status.ACTIVE),
                    distinct=True,
                ),
            )
            .order_by("tenant__name", "full_name", "id")
        )
        params = getattr(self.request, "query_params", self.request.GET)
        tenant_id = (params.get("tenant") or "").strip()
        if tenant_id:
            try:
                UUID(str(tenant_id))
            except (ValueError, TypeError):
                return queryset.none()
            queryset = queryset.filter(tenant_id=tenant_id)

        status_value = (params.get("status") or "").strip()
        if status_value:
            if status_value not in Student.Status.values:
                return queryset.none()
            queryset = queryset.filter(status=status_value)

        if params.get("has_active_subscription") == "true":
            queryset = queryset.filter(active_subscription_count__gt=0)
        if params.get("has_expired_subscription") == "true":
            queryset = queryset.filter(
                subscriptions__status=StudentSubscription.Status.EXPIRED
            ).distinct()
        if params.get("has_subscription") == "false":
            queryset = queryset.filter(subscription_count=0)
        return queryset

    @action(detail=False, methods=["get"])
    def summary(self, request):
        from uuid import UUID

        queryset = Student.objects.all()
        tenant_id = (request.query_params.get("tenant") or "").strip()
        if tenant_id:
            try:
                UUID(str(tenant_id))
            except (ValueError, TypeError):
                queryset = queryset.none()
            else:
                queryset = queryset.filter(tenant_id=tenant_id)
        return Response(
            {
                "students": queryset.count(),
                "active": queryset.filter(status=Student.Status.ACTIVE).count(),
                "inactive": queryset.filter(status=Student.Status.INACTIVE).count(),
                "archived": queryset.filter(status=Student.Status.ARCHIVED).count(),
                "with_active_subscription": queryset.filter(
                    subscriptions__status=StudentSubscription.Status.ACTIVE
                )
                .distinct()
                .count(),
                "expired_subscription": queryset.filter(
                    subscriptions__status=StudentSubscription.Status.EXPIRED
                )
                .distinct()
                .count(),
            }
        )
