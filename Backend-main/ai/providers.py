"""Calling a language model over plain HTTP (httpx, no vendor SDK).

complete() returns an AIResult; complete_json() returns just the dict. Without AI_API_KEY the
caller's prepared demo answer comes back with demo=True, so a stage demo works offline.

Provider failures become AIError with a status (400 or 503), a stable code and a message a
user can read. The API key and the raw provider reply never reach the logs.
"""

import base64
import hashlib
import logging
import time
from dataclasses import dataclass, field

import httpx
from django.conf import settings
from django.core.cache import cache

from .parsing import AIParseError, extract_json

logger = logging.getLogger("ai")

# Tests swap this for httpx.MockTransport.
TRANSPORT = None

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
OPENAI_URL = "https://api.openai.com/v1"
DEFAULT_MODELS = {"gemini": "gemini-3.5-flash-lite", "openai": "gpt-4o-mini"}
# Tried once when the main model times out, is overloaded or answers garbage.
# Tried in order when the main model fails; comma-separated in AI_FALLBACK_MODEL.
# Each Gemini model has its own free-tier quota, so a longer chain lasts longer.
DEFAULT_FALLBACK_MODELS = {
    "gemini": "gemini-3.1-flash-lite,gemini-3-flash-preview,gemini-3.5-flash,gemini-3.6-flash",
    "openai": "",
}
# Failures worth one more try on the fallback model.
RETRYABLE = {"ai_unavailable", "ai_timeout", "ai_busy", "ai_bad_response"}
QUICK_RETRY = {500, 502, 503}  # short overloads; 429 means a spent quota
EXHAUSTED_SECONDS = 600  # a model that answered 429 is skipped this long
QUICK_RETRY_DELAY = 1.0


class AIError(Exception):
    status_code = 503
    code = "ai_unavailable"
    message = "AI hozir ishlamayapti. Birozdan keyin qayta urinib ko‘ring."

    def __init__(self, message=None, *, code=None, status_code=None, upstream=None):
        self.message = message or self.message
        self.code = code or self.code
        self.status_code = status_code or self.status_code
        self.upstream = upstream  # provider HTTP status, for logs only
        super().__init__(self.message)


class AIBadRequest(AIError):
    status_code = 400
    code = "ai_bad_request"
    message = "AI bu so‘rovni qabul qilmadi. Rasm yoki matnni tekshiring."


@dataclass
class AIResult:
    data: dict
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    demo: bool = False
    extra: dict = field(default_factory=dict)


def config():
    provider = (getattr(settings, "AI_PROVIDER", "") or "gemini").strip().lower()
    if provider not in DEFAULT_MODELS:
        provider = "gemini"
    key = (getattr(settings, "AI_API_KEY", "") or "").strip()
    model = (getattr(settings, "AI_MODEL", "") or "").strip() or DEFAULT_MODELS[provider]
    fallback = getattr(settings, "AI_FALLBACK_MODEL", None)
    fallback = DEFAULT_FALLBACK_MODELS[provider] if fallback is None else fallback
    fallbacks = []
    for name in str(fallback or "").split(","):
        name = name.strip()
        if name and name != model and name not in fallbacks:
            fallbacks.append(name)
    return {
        "provider": provider,
        "key": key,
        "model": model,
        "fallback_models": fallbacks,
        "cache_seconds": int(getattr(settings, "AI_CACHE_SECONDS", 0) or 0),
        "timeout": float(getattr(settings, "AI_TIMEOUT", 25) or 25),
        "base_url": (getattr(settings, "AI_BASE_URL", "") or "").strip().rstrip("/"),
        "fallback_to_demo": bool(getattr(settings, "AI_FALLBACK_TO_DEMO", False)),
    }


def is_demo_mode():
    return not config()["key"]


def _demo(demo, cfg):
    if demo is None:
        raise AIError("AI ulanmagan.", code="ai_not_configured")
    data = demo() if callable(demo) else dict(demo)
    return AIResult(data=data, provider=cfg["provider"], model=cfg["model"], demo=True)


def complete(
    prompt,
    system="",
    images=(),
    *,
    demo=None,
    feature="generic",
    timeout=None,
    fallback=True,
    cache_answer=False,
):
    """Ask the model for a JSON object. images: [(bytes, mime_type), ...].

    On a timeout, overload, spent quota or unreadable answer the next model of the chain
    (AI_MODEL, then AI_FALLBACK_MODEL in order) is tried; fallback=False keeps one model.
    timeout overrides AI_TIMEOUT for this call. cache_answer=True reuses the answer to the
    very same request (same photo and task) for AI_CACHE_SECONDS: saves free-tier quota.
    """
    cfg = config()
    if timeout:
        cfg["timeout"] = float(timeout)
    if not cfg["key"]:
        return _demo(demo, cfg)
    models = [cfg["model"], *cfg["fallback_models"]]
    # Skip models whose quota is spent (429) for a while; if all are, try them anyway.
    live = [model for model in models if not _exhausted(cfg, model)] or models
    if not fallback:
        live = live[:1]
    images = list(images or ())
    answer_key = _answer_key(cfg, prompt, system, images) if cache_answer else None
    if answer_key:
        try:
            hit = cache.get(answer_key)
        except Exception:
            hit = None
        if hit:
            logger.info("ai call cached feature=%s provider=%s", feature, cfg["provider"])
            return AIResult(data=hit["data"], provider=cfg["provider"], model=hit["model"])
    error = None
    # The first model gets one quick second try on a short overload (503) before moving
    # down the chain: Gemini often answers 503 for a moment under load.
    plan = [live[0], live[0], *live[1:]]
    for attempt, model in enumerate(plan):
        if attempt == 1 and (error is None or error.upstream not in QUICK_RETRY):
            continue
        if attempt == 1:
            time.sleep(QUICK_RETRY_DELAY)
        started = time.monotonic()
        try:
            data, input_tokens, output_tokens = _attempt(
                {**cfg, "model": model}, prompt, system, images
            )
        except AIError as exc:
            error = exc
            if exc.upstream == 429:
                _mark_exhausted(cfg, model)
            logger.warning(
                "ai call failed feature=%s provider=%s model=%s code=%s upstream=%s elapsed=%.1fs",
                feature,
                cfg["provider"],
                model,
                exc.code,
                exc.upstream,
                time.monotonic() - started,
            )
            if exc.code in RETRYABLE and attempt + 1 < len(plan):
                continue
            break
        logger.info(
            "ai call ok feature=%s provider=%s model=%s tokens=%s/%s elapsed=%.1fs",
            feature,
            cfg["provider"],
            model,
            input_tokens,
            output_tokens,
            time.monotonic() - started,
        )
        if answer_key:
            try:
                cache.set(answer_key, {"data": data, "model": model}, cfg["cache_seconds"])
            except Exception:
                pass
        return AIResult(
            data=data,
            provider=cfg["provider"],
            model=model,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
        )
    if cfg["fallback_to_demo"] and demo is not None and error.status_code >= 500:
        return _demo(demo, cfg)
    raise error


def _attempt(cfg, prompt, system, images):
    call = _call_gemini if cfg["provider"] == "gemini" else _call_openai
    text, input_tokens, output_tokens = call(cfg, prompt, system, images)
    try:
        return extract_json(text), input_tokens, output_tokens
    except AIParseError as exc:
        raise AIError(
            "AI javobini o‘qib bo‘lmadi. Qayta urinib ko‘ring.", code="ai_bad_response"
        ) from exc


def _answer_key(cfg, prompt, system, images):
    if cfg["cache_seconds"] <= 0:
        return None
    digest = hashlib.sha256()
    for part in (cfg["provider"], system, prompt):
        digest.update(part.encode("utf-8"))
        digest.update(b"|")
    for data, mime in images:
        digest.update(mime.encode("ascii"))
        digest.update(hashlib.sha256(data).digest())
    return f"ai-answer:{digest.hexdigest()}"


def _exhausted_key(cfg, model):
    return f"ai-exhausted:{cfg['provider']}:{model}"


def _exhausted(cfg, model):
    try:
        return bool(cache.get(_exhausted_key(cfg, model)))
    except Exception:  # cache down: just try the model
        return False


def _mark_exhausted(cfg, model):
    try:
        cache.set(_exhausted_key(cfg, model), 1, EXHAUSTED_SECONDS)
    except Exception:
        pass


def complete_json(prompt, system="", images=(), *, demo=None, feature="generic"):
    return complete(prompt, system, images, demo=demo, feature=feature).data


def _post(cfg, url, headers, body):
    try:
        with httpx.Client(timeout=cfg["timeout"], transport=TRANSPORT) as client:
            response = client.post(url, headers=headers, json=body)
    except httpx.TimeoutException as exc:
        raise AIError(
            "AI javob berishga ulgurmadi. Qayta urinib ko‘ring.", code="ai_timeout"
        ) from exc
    except httpx.HTTPError as exc:
        raise AIError("AI bilan aloqa yo‘q. Internetni tekshiring.") from exc
    status = response.status_code
    if status in (401, 403):
        raise AIError(
            "AI kaliti noto‘g‘ri yoki muddati o‘tgan.", code="ai_not_configured", upstream=status
        )
    if status == 404:
        raise AIError(
            "AI modeli topilmadi. AI_MODEL sozlamasini tekshiring.",
            code="ai_model",
            upstream=status,
        )
    if status == 429:
        raise AIError(
            "AI band. Bir daqiqadan keyin qayta urinib ko‘ring.", code="ai_busy", upstream=status
        )
    if status in (400, 413, 422):
        raise AIBadRequest(upstream=status)
    if status >= 300:
        raise AIError(upstream=status)
    try:
        return response.json()
    except ValueError as exc:
        raise AIError("AI javobini o‘qib bo‘lmadi.", code="ai_bad_response") from exc


def _int(value):
    try:
        return max(int(value or 0), 0)
    except (TypeError, ValueError):
        return 0


def _call_gemini(cfg, prompt, system, images):
    parts = [
        {"inline_data": {"mime_type": mime, "data": base64.b64encode(data).decode("ascii")}}
        for data, mime in images
    ]
    parts.append({"text": prompt})
    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    url = cfg["base_url"] + "/models/{model}:generateContent" if cfg["base_url"] else GEMINI_URL
    payload = _post(
        cfg,
        url.format(model=cfg["model"]),
        {"x-goog-api-key": cfg["key"], "Content-Type": "application/json"},
        body,
    )
    if not isinstance(payload, dict):
        raise AIError("AI javobini o‘qib bo‘lmadi.", code="ai_bad_response")
    if (payload.get("promptFeedback") or {}).get("blockReason"):
        raise AIBadRequest("AI bu so‘rovga javob bermadi (xavfsizlik filtri).")
    candidates = payload.get("candidates") or []
    candidate = candidates[0] if candidates and isinstance(candidates[0], dict) else {}
    if candidate.get("finishReason") in {"SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"}:
        raise AIBadRequest("AI bu so‘rovga javob bermadi (xavfsizlik filtri).")
    text = "".join(
        part.get("text", "")
        for part in (candidate.get("content") or {}).get("parts") or []
        if isinstance(part, dict) and not part.get("thought")
    )
    usage = payload.get("usageMetadata") or {}
    output = _int(usage.get("candidatesTokenCount")) + _int(usage.get("thoughtsTokenCount"))
    return text, _int(usage.get("promptTokenCount")), output


def _call_openai(cfg, prompt, system, images):
    content = [{"type": "text", "text": prompt}]
    for data, mime in images:
        encoded = base64.b64encode(data).decode("ascii")
        content.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{encoded}"}})
    messages = [{"role": "system", "content": system}] if system else []
    messages.append({"role": "user", "content": content})
    body = {
        "model": cfg["model"],
        "messages": messages,
        "response_format": {"type": "json_object"},
    }
    payload = _post(
        cfg,
        (cfg["base_url"] or OPENAI_URL) + "/chat/completions",
        {"Authorization": f"Bearer {cfg['key']}", "Content-Type": "application/json"},
        body,
    )
    if not isinstance(payload, dict):
        raise AIError("AI javobini o‘qib bo‘lmadi.", code="ai_bad_response")
    choices = payload.get("choices") or []
    first = choices[0] if choices and isinstance(choices[0], dict) else {}
    text = (first.get("message") or {}).get("content") or ""
    if isinstance(text, list):
        text = "".join(part.get("text", "") for part in text if isinstance(part, dict))
    usage = payload.get("usage") or {}
    return text, _int(usage.get("prompt_tokens")), _int(usage.get("completion_tokens"))
