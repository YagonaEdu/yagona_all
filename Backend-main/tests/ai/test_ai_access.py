from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from ai import providers, service
from ai.models import AIUsage

API = "/api/v1"


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)
    yield
    cache.clear()


class FakeRequest:
    def __init__(self, tenant):
        self.tenant = tenant
        self.membership = None


def usage(tenant, *, tokens=(0, 0), demo=False, success=True, feature="tutor", when=None):
    row = AIUsage.objects.create(
        tenant=tenant,
        feature=feature,
        provider="gemini",
        input_tokens=tokens[0],
        output_tokens=tokens[1],
        is_demo=demo,
        success=success,
    )
    if when is not None:
        AIUsage.objects.filter(pk=row.pk).update(created_at=when)
    return row


def run(tenant):
    return service.run(FakeRequest(tenant), "tutor", "p", "s", demo=lambda: {"ok": True})


@pytest.fixture
def platform_client(owner):
    owner.is_superuser = True
    owner.save(update_fields=["is_superuser"])
    client = APIClient()
    client.force_authenticate(owner)
    return client


# --- enforcement ---------------------------------------------------------------------------


def test_disabled_centre_is_refused_and_nothing_is_recorded(tenant):
    tenant.ai_enabled = False
    tenant.save()
    with pytest.raises(service.AIServiceError) as exc:
        run(tenant)
    assert exc.value.status_code == 403
    assert exc.value.get_codes() == "ai_disabled"
    assert not AIUsage.objects.exists()


def test_token_limit_counts_only_real_successful_calls_this_month(tenant):
    tenant.ai_monthly_token_limit = 1000
    tenant.save()
    usage(tenant, tokens=(600, 300))
    usage(tenant, tokens=(5000, 0), demo=True)  # demo is free
    usage(tenant, tokens=(5000, 0), success=False)
    usage(tenant, tokens=(5000, 0), when=service.month_start() - timedelta(minutes=1))
    assert run(tenant).data == {"ok": True}  # 900 < 1000

    usage(tenant, tokens=(100, 0))
    with pytest.raises(service.AIServiceError) as exc:
        run(tenant)
    assert exc.value.get_codes() == "ai_limit_reached"


def test_request_limit(tenant):
    tenant.ai_monthly_request_limit = 2
    tenant.save()
    usage(tenant)
    run(tenant)  # demo answer: recorded but not billable
    usage(tenant)
    with pytest.raises(service.AIServiceError):
        run(tenant)


def test_refusal_reaches_the_api_as_readable_403(api_client, tenant, academic_setup):
    _course, group, _room = academic_setup
    tenant.ai_enabled = False
    tenant.save()
    response = api_client.post(
        f"{API}/ai/homework-generator",
        {"group": str(group.id), "topics": ["Present Simple"]},
        format="json",
    )
    assert response.status_code == 403
    body = response.json()
    assert body["code"] == "ai_disabled"
    assert "AI" in (body.get("message") or body.get("detail") or "")


# --- platform API --------------------------------------------------------------------------


def test_usage_report_and_access_update(platform_client, tenant, other_tenant):
    usage(tenant, tokens=(100, 50), feature="tutor")
    usage(tenant, tokens=(10, 5), feature="selftest")
    usage(tenant, success=False, feature="tutor")
    usage(other_tenant, tokens=(1, 1), feature="tutor", when=timezone.now() - timedelta(days=60))

    body = platform_client.get(f"{API}/platform/ai/usage?days=30").json()
    assert body["totals"]["tokens"] == 165
    assert body["totals"]["requests"] == 2
    assert body["totals"]["failed"] == 1
    assert {row["feature"]: row["tokens"] for row in body["by_feature"]} == {
        "selftest": 15,
        "tutor": 150,
    }
    assert sum(day["tokens"] for day in body["by_day"]) == 165
    alpha, beta = body["centers"]
    assert alpha["name"] == "Alpha Center"
    assert alpha["period"]["tokens"] == 165
    assert alpha["month"]["tokens"] == 165
    assert alpha["ai_enabled"] is True and alpha["ai_monthly_token_limit"] == 2_000_000
    assert beta["period"]["tokens"] == 0

    wide = platform_client.get(f"{API}/platform/ai/usage?days=90").json()
    assert wide["totals"]["tokens"] == 167

    response = platform_client.patch(
        f"{API}/platform/ai/centers/{tenant.id}",
        {"ai_enabled": False, "ai_monthly_token_limit": 5000},
        format="json",
    )
    assert response.status_code == 200
    assert response.json()["ai_enabled"] is False
    tenant.refresh_from_db()
    assert tenant.ai_enabled is False and tenant.ai_monthly_token_limit == 5000

    response = platform_client.patch(
        f"{API}/platform/ai/centers/{tenant.id}", {"ai_monthly_token_limit": None}, format="json"
    )
    tenant.refresh_from_db()
    assert tenant.ai_monthly_token_limit is None

    bad = platform_client.patch(
        f"{API}/platform/ai/centers/{tenant.id}", {"ai_monthly_token_limit": -1}, format="json"
    )
    assert bad.status_code == 400


@pytest.mark.parametrize("query", ["days=0", "days=x", "from=2026-05-02&to=2026-05-01", "days=400"])
def test_usage_report_rejects_bad_period(platform_client, query):
    assert platform_client.get(f"{API}/platform/ai/usage?{query}").status_code == 400


def test_platform_ai_endpoints_need_platform_admin(api_client, tenant):
    assert api_client.get(f"{API}/platform/ai/usage").status_code == 403
    response = api_client.patch(
        f"{API}/platform/ai/centers/{tenant.id}", {"ai_enabled": False}, format="json"
    )
    assert response.status_code == 403
    assert APIClient().get(f"{API}/platform/ai/usage").status_code == 401
