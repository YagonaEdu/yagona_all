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
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from billing.models import StudentSubscription
from core.permissions import IsPlatformAdmin
from students.models import Student

from .models import Membership, PlatformPlan, Tenant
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

    def perform_destroy(self, instance):
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])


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

    def get_queryset(self):
        trial_flag = PlatformPlan.objects.filter(code=OuterRef("plan")).values("is_trial")[:1]
        queryset = (
            Tenant.objects.annotate(
                staff_count=Count(
                    "memberships",
                    filter=~Q(memberships__role=Membership.Role.STUDENT),
                    distinct=True,
                ),
                student_count=Count("student", distinct=True),
                plan_is_trial=Coalesce(
                    Subquery(trial_flag, output_field=BooleanField()),
                    Value(False),
                    output_field=BooleanField(),
                ),
            )
            .prefetch_related("documents")
            .order_by("name")
        )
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
        tenant = serializer.save()
        data = PlatformTenantSerializer(self.get_queryset().get(pk=tenant.pk)).data
        return Response(data)

    def partial_update(self, request, *args, **kwargs):
        kwargs["partial"] = True
        return self.update(request, *args, **kwargs)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tenant = serializer.save()
        data = PlatformTenantSerializer(self.get_queryset().get(pk=tenant.pk)).data
        data.pop("owner_password", None)
        return Response(data, status=status.HTTP_201_CREATED)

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
