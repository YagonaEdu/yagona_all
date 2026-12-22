"""Platform admin: which centres may use AI, their monthly caps and how much they use."""

from datetime import date, timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce, TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from audit.models import record_platform
from core.permissions import IsPlatformAdmin
from tenants.models import Tenant

from . import service
from .models import AIUsage

MAX_DAYS = 366
EMPTY = {"requests": 0, "failed": 0, "input_tokens": 0, "output_tokens": 0, "tokens": 0}


class AIAccessSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tenant
        fields = ["ai_enabled", "ai_monthly_token_limit", "ai_monthly_request_limit"]


def _period(request):
    """from/to dates (YYYY-MM-DD, inclusive) or the last `days` days; 30 by default."""
    today = timezone.localdate()
    params = request.query_params
    try:
        if params.get("from") or params.get("to"):
            date_to = date.fromisoformat(params["to"]) if params.get("to") else today
            date_from = (
                date.fromisoformat(params["from"])
                if params.get("from")
                else date_to - timedelta(days=29)
            )
        else:
            days = int(params.get("days") or 30)
            if days < 1:
                raise ValueError
            date_to, date_from = today, today - timedelta(days=days - 1)
    except ValueError as exc:
        raise ValidationError({"period": "Invalid period."}) from exc
    if date_from > date_to:
        raise ValidationError({"period": "'from' is after 'to'."})
    if (date_to - date_from).days >= MAX_DAYS:
        raise ValidationError({"period": f"At most {MAX_DAYS} days."})
    return date_from, date_to


def _sums():
    return {
        "requests": Count("id", filter=Q(success=True)),
        "failed": Count("id", filter=Q(success=False)),
        "input_tokens": Coalesce(Sum("input_tokens"), 0),
        "output_tokens": Coalesce(Sum("output_tokens"), 0),
    }


def _row(row, *keys):
    data = {key: row[key] for key in (*keys, *EMPTY) if key in row}
    return {**data, "tokens": row["input_tokens"] + row["output_tokens"]}


def _access(tenant):
    return {
        "ai_enabled": tenant.ai_enabled,
        "ai_monthly_token_limit": tenant.ai_monthly_token_limit,
        "ai_monthly_request_limit": tenant.ai_monthly_request_limit,
    }


class PlatformAIUsageView(APIView):
    """GET platform/ai/usage?days=30 | ?from=&to= — totals, per feature, per day, per centre."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def get(self, request):
        date_from, date_to = _period(request)
        usage = AIUsage.objects.filter(
            created_at__date__gte=date_from, created_at__date__lte=date_to
        )
        totals = _row(usage.aggregate(**_sums()))
        by_feature = [
            _row(row, "feature")
            for row in usage.values("feature").annotate(**_sums()).order_by("feature")
        ]
        by_day = [
            {**_row(row), "day": row["day"].isoformat()}
            for row in usage.annotate(day=TruncDate("created_at"))
            .values("day")
            .annotate(**_sums())
            .order_by("day")
        ]
        per_tenant = {
            row["tenant"]: _row(row)
            for row in usage.values("tenant").annotate(**_sums()).order_by()
        }
        features = {}
        for row in usage.values("tenant", "feature").annotate(**_sums()).order_by("feature"):
            features.setdefault(row["tenant"], []).append(_row(row, "feature"))

        month = {
            row["tenant"]: _row(row)
            for row in AIUsage.objects.filter(
                created_at__gte=service.month_start(), success=True, is_demo=False
            )
            .values("tenant")
            .annotate(**_sums())
            .order_by()
        }

        centers = []
        for tenant in Tenant.objects.order_by("name"):
            used = per_tenant.get(tenant.id, EMPTY)
            centers.append(
                {
                    "id": str(tenant.id),
                    "name": tenant.name,
                    "is_active": tenant.is_active,
                    **_access(tenant),
                    "month": _month(month.get(tenant.id, EMPTY)),
                    "period": used,
                    "by_feature": features.get(tenant.id, []),
                }
            )
        centers.sort(key=lambda row: (-row["period"]["tokens"], -row["period"]["requests"]))
        return Response(
            {
                "from": date_from.isoformat(),
                "to": date_to.isoformat(),
                "month_start": timezone.localdate(service.month_start()).isoformat(),
                "totals": totals,
                "by_feature": by_feature,
                "by_day": by_day,
                "centers": centers,
            }
        )


def _month(row):
    return {key: row[key] for key in ("requests", "input_tokens", "output_tokens", "tokens")}


class PlatformAIAccessView(APIView):
    """PATCH platform/ai/centers/<id> — turn AI on/off and set monthly caps (null = no cap)."""

    permission_classes = [IsAuthenticated, IsPlatformAdmin]

    def patch(self, request, pk):
        tenant = get_object_or_404(Tenant, pk=pk)
        payload = AIAccessSerializer(tenant, data=request.data, partial=True)
        payload.is_valid(raise_exception=True)
        before = _access(tenant)
        payload.save()
        after = _access(tenant)
        changes = {key: [before[key], after[key]] for key in after if before[key] != after[key]}
        if changes:
            record_platform(
                actor=request.user,
                action="ai.access",
                request=request,
                tenant=tenant,
                changes=changes,
            )
        return Response(
            {"id": str(tenant.id), **_access(tenant), "month": service.month_usage(tenant)}
        )
