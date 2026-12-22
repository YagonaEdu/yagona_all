from decimal import Decimal

import pytest
from django.core.cache import cache

from ai import risk

API = "/api/v1/ai/churn-risk"


def signals(**extra):
    base = {
        "attendance_rate": 0.95,
        "marks": 8,
        "previous_rate": 0.95,
        "previous_marks": 8,
        "absent_streak": 0,
        "overdue_amount": Decimal("0"),
        "overdue_days": 0,
        "missed_homework": 0,
    }
    base.update(extra)
    return base


def test_healthy_student_is_low():
    score, level, _ = risk.score_student(signals())
    assert (score, level) == (0, "low")


def test_everything_bad_is_high_and_capped():
    score, level, parts = risk.score_student(
        signals(
            attendance_rate=0.2,
            previous_rate=0.9,
            absent_streak=5,
            overdue_amount=Decimal("1200000"),
            overdue_days=40,
            missed_homework=4,
        )
    )
    assert score == 100 and level == "high"
    assert parts == risk.WEIGHTS


def test_medium_band_and_few_marks_ignored():
    _, level, _ = risk.score_student(
        signals(attendance_rate=0.6, absent_streak=2, overdue_amount=Decimal("1"), overdue_days=3)
    )
    assert level == "medium"
    score, _, _ = risk.score_student(signals(attendance_rate=0.0, marks=1))
    assert score == 0


def test_reasons_in_three_languages():
    sig = signals(overdue_amount=Decimal("600000"), overdue_days=16)
    _, _, parts = risk.score_student(sig)
    assert risk.reasons(sig, parts, "uz")[0]["text"] == "600 000 so‘m qarz, 16 kun kechikkan"
    assert "Долг 600 000" in risk.reasons(sig, parts, "ru")[0]["text"]
    assert "Owes 600 000" in risk.reasons(sig, parts, "en")[0]["text"]


def test_ai_payload_has_no_surname_or_phone():
    rows = [
        {
            "name": "Jasur Toshmatov",
            "phone": "+998901234567",
            "score": 70,
            "level": "high",
            "signals": signals(attendance_rate=0.3),
        }
    ]
    payload = risk.ai_payload(rows)
    assert payload[0]["name"] == "Jasur"
    assert "Toshmatov" not in str(payload) and "998901234567" not in str(payload)


def test_apply_ai_keeps_templates_for_garbage():
    row = {"level": "high", "action": "template", "action_source": "template"}
    rows = [{**row, "parts": {"debt": 20}}]
    summary = risk.apply_ai(rows, {"actions": [{"i": 0, "action": "Call mum"}, "x"]}, "en")
    assert rows[0]["action"] == "Call mum" and summary
    rows[0]["action"] = "template"
    risk.apply_ai(rows, "nonsense", "en")
    assert rows[0]["action"] == "template"


@pytest.mark.django_db
def test_endpoint_demo_mode_and_roles(api_client, teacher_membership, tenant):
    cache.clear()
    response = api_client.get(f"{API}?language=ru")
    assert response.status_code == 200
    body = response.json()
    assert body["demo"] is True and body["counts"] == {"high": 0, "medium": 0, "low": 0}
    assert body["summary"]


@pytest.mark.django_db
def test_seed_demo_gives_high_and_medium_risk(settings, tmp_path):
    from django.core.management import call_command

    from tenants.models import Tenant

    settings.MEDIA_ROOT = tmp_path
    call_command("seed_demo", verbosity=0)
    call_command("seed_demo", verbosity=0)  # idempotent
    tenant = Tenant.objects.order_by("created_at").first()
    rows = risk.rank(risk.collect(tenant), "uz")
    levels = {row["name"]: row["level"] for row in rows}
    assert levels["Jasur Toshmatov"] == "high"
    assert levels["Malika Yusupova"] == "high"
    assert levels["Sherzod Aliyev"] == "medium"
    assert levels["Kamola Nazarova"] == "medium"


@pytest.mark.django_db
def test_endpoint_survives_ai_failure(settings, tmp_path, monkeypatch):
    import httpx
    from django.core.management import call_command
    from rest_framework.test import APIClient

    from ai import providers
    from tenants.models import Membership

    settings.MEDIA_ROOT = tmp_path
    call_command("seed_demo", verbosity=0)
    owner = Membership.objects.filter(role=Membership.Role.OWNER).select_related("user").first()
    client = APIClient()
    client.force_authenticate(owner.user)
    client.credentials(HTTP_X_TENANT_ID=str(owner.tenant_id))
    settings.AI_API_KEY = "test-key"
    calls = []

    def handler(request):
        calls.append(str(request.url))
        return httpx.Response(503)

    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))
    cache.clear()
    body = client.get(f"{API}?language=en").json()
    assert body["ai_available"] is False and body["demo"] is False
    assert body["counts"]["high"] >= 2
    top = body["students"][0]
    assert top["action_source"] == "template" and top["action"] and top["reasons"]
    assert len(calls) == 2  # one quick retry, no slow fallback model for the dashboard


def test_template_action_picks_the_most_urgent_signal():
    assert risk.template_action({"attendance": 30, "streak": 15, "debt": 20}, "uz").startswith(
        "Bugun"
    )
    assert "рассрочку" in risk.template_action({"attendance": 30, "debt": 8}, "ru")
    assert risk.template_action({}, "en") == "No action needed for now"


@pytest.mark.django_db
def test_teacher_sees_only_own_groups_and_accountant_is_denied(settings, tmp_path):
    from django.core.management import call_command
    from rest_framework.test import APIClient

    from tenants.models import Membership
    from users.models import User

    settings.MEDIA_ROOT = tmp_path
    call_command("seed_demo", verbosity=0)
    teacher = Membership.objects.get(user__email="teacher@example.com")

    def client_for(user):
        client = APIClient()
        client.force_authenticate(user)
        client.credentials(HTTP_X_TENANT_ID=str(teacher.tenant_id))
        return client

    cache.clear()
    own = client_for(teacher.user).get(API).json()
    assert {"Jasur Toshmatov", "Malika Yusupova"} <= {row["name"] for row in own["students"]}

    idle = Membership.objects.create(
        tenant=teacher.tenant,
        user=User.objects.create_user(phone="998900001122", password="StrongPass123"),
        role=Membership.Role.TEACHER,
    )
    assert client_for(idle.user).get(API).json()["students"] == []
    accountant = Membership.objects.get(tenant=teacher.tenant, role=Membership.Role.ACCOUNTANT)
    assert client_for(accountant.user).get(API).status_code == 403
