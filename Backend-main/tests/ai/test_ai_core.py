import base64
import json
import logging

import httpx
import pytest
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient

from ai import providers, service
from ai.models import AIUsage
from ai.parsing import (
    AIParseError,
    clean_choice,
    clean_list,
    clean_number,
    clean_str,
    extract_json,
)

API = "/api/v1"
SECRET = "sk-test-SECRET-never-logged"


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    cache.clear()
    monkeypatch.setattr(providers, "TRANSPORT", None)
    yield
    cache.clear()


def mock(monkeypatch, handler):
    monkeypatch.setattr(providers, "TRANSPORT", httpx.MockTransport(handler))


def gemini_reply(text, prompt_tokens=120, output_tokens=40):
    return httpx.Response(
        200,
        json={
            "candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": "STOP"}],
            "usageMetadata": {
                "promptTokenCount": prompt_tokens,
                "candidatesTokenCount": output_tokens,
            },
        },
    )


# --- parsing -------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text",
    [
        '{"score": 3}',
        '```json\n{"score": 3}\n```',
        'Mana natija:\n```\n{"score": 3}\n```\nOmad!',
        'Here you go: {"score": 3} hope it helps',
        '{"score": 3,}',
        '[{"score": 3}]',
    ],
)
def test_extract_json_handles_fences_and_noise(text):
    assert extract_json(text) == {"score": 3}


def test_extract_json_keeps_braces_inside_strings():
    text = 'noise {"where": "line {2}", "fix": "a } b", "n": {"x": 1}} tail }'
    assert extract_json(text) == {"where": "line {2}", "fix": "a } b", "n": {"x": 1}}


@pytest.mark.parametrize("text", ["", "   ", "no json here", "{broken", "[1, 2]", None, 42])
def test_extract_json_rejects_garbage(text):
    with pytest.raises(AIParseError):
        extract_json(text)


def test_cleaners_keep_values_in_range():
    assert clean_number("3,5", 0, 5, 0, step=0.5) == 3.5
    assert clean_number("4/5", 0, 5, 0) == 4
    assert clean_number(99, 0, 5, 0) == 5
    assert clean_number(-2, 0, 5, 0) == 0
    assert clean_number(3.26, 0, 5, 0, step=0.5) == 3.5
    assert clean_number("abc", 0, 5, 1) == 1
    assert clean_number(float("nan"), 0, 5, 1) == 1
    assert clean_number(True, 0, 5, 1) == 1
    assert clean_str("x" * 50, 10) == "x" * 9 + "…"
    assert clean_str({"a": 1}, 10, "d") == "d"
    assert clean_str(7, 10) == "7"
    assert clean_choice(" Correct ", {"correct", "wrong"}, "wrong") == "correct"
    assert clean_choice("maybe", {"correct", "wrong"}, "wrong") == "wrong"
    assert clean_list(["a", "", None, "b", "c"], 2, lambda v: clean_str(v, 5)) == ["a", "b"]
    assert clean_list("one", 3, lambda v: clean_str(v, 5)) == ["one"]
    assert clean_list(5, 3, lambda v: v) == []


# --- providers -----------------------------------------------------------------------------


def test_demo_mode_without_key_returns_prepared_answer():
    result = providers.complete("p", demo={"ok": True})
    assert result.demo is True
    assert result.data == {"ok": True}
    assert providers.is_demo_mode()


def test_demo_mode_without_prepared_answer_is_503():
    with pytest.raises(providers.AIError) as exc:
        providers.complete("p")
    assert exc.value.status_code == 503


@override_settings(AI_API_KEY=SECRET, AI_MODEL="gemini-test")
def test_gemini_request_shape_and_tokens(monkeypatch):
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["key"] = request.headers.get("x-goog-api-key")
        seen["body"] = json.loads(request.content)
        return gemini_reply('```json\n{"score": 4}\n```')

    mock(monkeypatch, handler)
    result = providers.complete("check this", "be strict", [(b"\x89PNGdata", "image/png")])

    assert seen["url"].endswith("/v1beta/models/gemini-test:generateContent")
    assert seen["key"] == SECRET
    body = seen["body"]
    assert body["generationConfig"] == {"responseMimeType": "application/json"}
    assert "temperature" not in json.dumps(body)
    parts = body["contents"][0]["parts"]
    assert parts[0]["inline_data"] == {
        "mime_type": "image/png",
        "data": base64.b64encode(b"\x89PNGdata").decode(),
    }
    assert parts[-1]["text"] == "check this"
    assert body["systemInstruction"]["parts"][0]["text"] == "be strict"
    assert result.data == {"score": 4}
    assert (result.input_tokens, result.output_tokens, result.demo) == (120, 40, False)


@override_settings(AI_API_KEY=SECRET, AI_PROVIDER="openai", AI_MODEL="gpt-test")
def test_openai_compatible_provider(monkeypatch):
    seen = {}

    def handler(request):
        seen["auth"] = request.headers.get("authorization")
        seen["body"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": '{"verdict": "correct"}'}}],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5},
            },
        )

    mock(monkeypatch, handler)
    result = providers.complete("q", "sys", [(b"img", "image/jpeg")])
    assert seen["auth"] == f"Bearer {SECRET}"
    assert seen["body"]["model"] == "gpt-test"
    assert seen["body"]["response_format"] == {"type": "json_object"}
    assert "temperature" not in seen["body"]
    image = seen["body"]["messages"][1]["content"][1]["image_url"]["url"]
    assert image.startswith("data:image/jpeg;base64,")
    assert result.data == {"verdict": "correct"}
    assert (result.input_tokens, result.output_tokens) == (10, 5)


@pytest.mark.parametrize(
    ("response", "status", "code"),
    [
        (httpx.Response(401, json={}), 503, "ai_not_configured"),
        (httpx.Response(429, json={}), 503, "ai_busy"),
        (httpx.Response(500, text="boom"), 503, "ai_unavailable"),
        (httpx.Response(400, json={"error": "bad image"}), 400, "ai_bad_request"),
        (httpx.Response(200, text="<html>not json</html>"), 503, "ai_bad_response"),
        (
            httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "nope"}]}}]}),
            503,
            "ai_bad_response",
        ),
        (httpx.Response(200, json={"promptFeedback": {"blockReason": "SAFETY"}}), 400, None),
    ],
)
@override_settings(AI_API_KEY=SECRET)
def test_provider_errors_map_to_400_or_503(monkeypatch, caplog, response, status, code):
    mock(monkeypatch, lambda request: response)
    caplog.set_level(logging.DEBUG)
    with pytest.raises(providers.AIError) as exc:
        providers.complete("p")
    assert exc.value.status_code == status
    if code:
        assert exc.value.code == code
    assert SECRET not in caplog.text
    assert "bad image" not in caplog.text and "boom" not in caplog.text


@override_settings(AI_API_KEY=SECRET)
def test_timeout_is_503(monkeypatch):
    def handler(request):
        raise httpx.ReadTimeout("slow", request=request)

    mock(monkeypatch, handler)
    with pytest.raises(providers.AIError) as exc:
        providers.complete("p")
    assert (exc.value.status_code, exc.value.code) == (503, "ai_timeout")


@override_settings(AI_API_KEY=SECRET, AI_FALLBACK_TO_DEMO=True)
def test_fallback_to_demo_when_network_is_down(monkeypatch):
    def handler(request):
        raise httpx.ConnectError("offline", request=request)

    mock(monkeypatch, handler)
    result = providers.complete("p", demo={"ok": 1})
    assert result.demo is True and result.data == {"ok": 1}


# --- service and API -----------------------------------------------------------------------


class FakeRequest:
    def __init__(self, tenant, membership=None):
        self.tenant = tenant
        self.membership = membership


def test_service_records_usage_and_hides_errors(tenant, teacher_membership, monkeypatch):
    request = FakeRequest(tenant, teacher_membership)
    service.run(request, "notebook_check", "p", "sys", demo={"ok": True})
    usage = AIUsage.objects.get()
    assert usage.is_demo and usage.success and usage.created_by == teacher_membership

    with override_settings(AI_API_KEY=SECRET):
        mock(monkeypatch, lambda request: httpx.Response(500))
        with pytest.raises(service.AIServiceError) as exc:
            service.run(request, "notebook_check", "p", "sys")
    assert exc.value.status_code == 503
    failed = AIUsage.objects.filter(success=False).get()
    assert failed.is_demo is False


@override_settings(AI_API_KEY=SECRET)
def test_service_records_tokens(tenant, monkeypatch):
    mock(monkeypatch, lambda request: gemini_reply('{"a": 1}', 300, 70))
    service.run(FakeRequest(tenant), "churn_risk", "p", "sys")
    usage = AIUsage.objects.get()
    assert (usage.input_tokens, usage.output_tokens, usage.is_demo) == (300, 70, False)
    assert usage.created_by is None


def test_system_prompt_always_carries_the_content_rule(tenant, monkeypatch):
    seen = {}

    def fake_complete(prompt, system, images, **kwargs):
        seen["system"] = system
        return providers.AIResult(data={}, provider="gemini", model="m", demo=True)

    monkeypatch.setattr(providers, "complete", fake_complete)
    service.run(FakeRequest(tenant), "f", "p", "Grade the work.")
    assert seen["system"].startswith("Grade the work.")
    assert "CONTENT" in seen["system"]


def test_status_endpoint(api_client):
    response = api_client.get(f"{API}/ai/status")
    assert response.status_code == 200
    assert response.json() == {"provider": "gemini", "model": "gemini-3.5-flash-lite", "demo": True}

    with override_settings(AI_API_KEY=SECRET, AI_PROVIDER="openai", AI_MODEL="gpt-x"):
        body = api_client.get(f"{API}/ai/status").json()
    assert body == {"provider": "openai", "model": "gpt-x", "demo": False}
    assert SECRET not in json.dumps(body)


def test_status_requires_membership(owner, other_tenant):
    client = APIClient()
    client.force_authenticate(owner)
    client.credentials(HTTP_X_TENANT_ID=str(other_tenant.id))
    assert client.get(f"{API}/ai/status").status_code == 404
    assert APIClient().get(f"{API}/ai/status").status_code == 401


@override_settings(AI_API_KEY=SECRET, AI_MODEL="main-model", AI_FALLBACK_MODEL="spare-model")
def test_fallback_model_gets_one_more_try(monkeypatch, caplog):
    seen = []

    def handler(request):
        seen.append(request.url.path)
        if "main-model" in request.url.path:
            return httpx.Response(503, json={"error": {"message": "overloaded"}})
        return gemini_reply('{"ok": true}')

    mock(monkeypatch, handler)
    monkeypatch.setattr(providers, "QUICK_RETRY_DELAY", 0)
    caplog.set_level(logging.INFO)
    result = providers.complete("p")
    assert result.data == {"ok": True} and result.model == "spare-model"
    assert len(seen) == 3  # main, quick retry of main, then the fallback
    assert "upstream=503" in caplog.text and "overloaded" not in caplog.text


@override_settings(AI_API_KEY=SECRET, AI_MODEL="main-model", AI_FALLBACK_MODEL="spare-model")
def test_no_retry_on_client_errors(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        return httpx.Response(400, json={})

    mock(monkeypatch, handler)
    with pytest.raises(providers.AIError) as exc:
        providers.complete("p")
    assert exc.value.status_code == 400 and len(calls) == 1


@override_settings(AI_API_KEY=SECRET, AI_MODEL="main-model", AI_FALLBACK_MODEL="spare-model")
def test_short_overload_is_retried_on_the_same_model(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.path)
        return httpx.Response(503) if len(seen) == 1 else gemini_reply('{"ok": 1}')

    mock(monkeypatch, handler)
    monkeypatch.setattr(providers, "QUICK_RETRY_DELAY", 0)
    result = providers.complete("p")
    assert result.model == "main-model" and len(seen) == 2


@override_settings(AI_API_KEY=SECRET, AI_MODEL="main-model", AI_FALLBACK_MODEL="spare-model")
def test_timeout_goes_straight_to_fallback(monkeypatch):
    seen = []

    def handler(request):
        seen.append(request.url.path)
        if "main-model" in request.url.path:
            raise httpx.ReadTimeout("slow", request=request)
        return gemini_reply('{"ok": 1}')

    mock(monkeypatch, handler)
    assert providers.complete("p").model == "spare-model" and len(seen) == 2


@override_settings(AI_API_KEY=SECRET, AI_MODEL="main", AI_FALLBACK_MODEL="spare, third")
def test_spent_quota_moves_down_the_chain_and_is_remembered(monkeypatch):
    seen = []

    def handler(request):
        model = request.url.path.split("/")[-1].split(":")[0]
        seen.append(model)
        if model in ("main", "spare"):
            return httpx.Response(429, json={})
        return gemini_reply('{"ok": 1}')

    mock(monkeypatch, handler)
    assert providers.complete("p").model == "third"
    assert seen == ["main", "spare", "third"]  # no quick retry on 429
    seen.clear()
    assert providers.complete("p").model == "third"
    assert seen == ["third"]  # spent models are skipped for a while


@override_settings(AI_API_KEY=SECRET, AI_CACHE_SECONDS=3600)
def test_same_request_is_answered_from_cache_when_asked(monkeypatch):
    calls = []

    def handler(request):
        calls.append(1)
        return gemini_reply('{"score": 3}')

    mock(monkeypatch, handler)
    image = [(b"\x89PNGdata", "image/png")]
    first = providers.complete("task", "sys", image, cache_answer=True)
    second = providers.complete("task", "sys", image, cache_answer=True)
    assert first.data == second.data == {"score": 3} and len(calls) == 1
    providers.complete("task", "sys", [(b"\x89PNGother", "image/png")], cache_answer=True)
    providers.complete("task", "sys", image)  # not asked to cache: always calls
    assert len(calls) == 3
