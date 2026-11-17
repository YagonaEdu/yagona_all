"""Turning a model's text into a safe dict, and keeping every field in its lane.

Models wrap JSON in ```json fences, add a sentence before it, leave trailing commas or skip
fields. Nothing here trusts the reply: strings are cut to length, numbers clamped, enums
checked against a fixed list.
"""

import json
import math
import re


class AIParseError(ValueError):
    """The reply holds no JSON object we can read."""


_FENCE = re.compile(r"```(?:json|JSON)?\s*(.*?)```", re.S)
_TRAILING_COMMA = re.compile(r",(\s*[}\]])")


def _balanced_object(text):
    """The first {...} block in text, honouring braces inside JSON strings."""
    start = text.find("{")
    while start != -1:
        depth = 0
        in_string = False
        escaped = False
        for index in range(start, len(text)):
            char = text[index]
            if in_string:
                if escaped:
                    escaped = False
                elif char == "\\":
                    escaped = True
                elif char == '"':
                    in_string = False
                continue
            if char == '"':
                in_string = True
            elif char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    return text[start : index + 1]
        start = text.find("{", start + 1)
    return None


def _loads(candidate):
    for attempt in (candidate, _TRAILING_COMMA.sub(r"\1", candidate)):
        try:
            return json.loads(attempt)
        except (TypeError, ValueError):
            continue
    return None


def extract_json(text):
    """Return the JSON object in a model reply, or raise AIParseError."""
    if isinstance(text, dict):
        return text
    if not isinstance(text, str) or not text.strip():
        raise AIParseError("empty reply")
    candidates = [text.strip()]
    candidates += [block.strip() for block in _FENCE.findall(text)]
    for source in list(candidates):
        block = _balanced_object(source)
        if block:
            candidates.append(block)
    for candidate in candidates:
        value = _loads(candidate)
        if isinstance(value, list) and len(value) == 1:
            value = value[0]
        if isinstance(value, dict):
            return value
    raise AIParseError("no JSON object in reply")


def clean_str(value, max_len, default=""):
    if value is None:
        return default
    if isinstance(value, int | float) and not isinstance(value, bool):
        value = str(value)
    if not isinstance(value, str):
        return default
    value = value.replace("\x00", "").strip()
    if len(value) > max_len:
        value = value[: max_len - 1].rstrip() + "…"
    return value or default


def clean_number(value, low, high, default, step=None):
    """A float inside [low, high]; strings like "3,5" or "4/5" are read when possible."""
    if isinstance(value, bool) or value is None:
        return default
    if isinstance(value, str):
        text = value.strip().replace(",", ".")
        if "/" in text:
            text = text.split("/", 1)[0]
        match = re.search(r"-?\d+(?:\.\d+)?", text)
        if not match:
            return default
        value = match.group(0)
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    if math.isnan(number) or math.isinf(number):
        return default
    number = min(max(number, low), high)
    if step:
        number = round(round(number / step) * step, 4)
        number = min(max(number, low), high)
    return number


def clean_choice(value, choices, default):
    if isinstance(value, str):
        value = value.strip().lower()
        if value in choices:
            return value
    return default


def clean_list(value, max_items, item):
    """Run item() over each element, drop the empty results, keep at most max_items."""
    if isinstance(value, str | dict):
        value = [value]
    if not isinstance(value, list | tuple):
        return []
    cleaned = []
    for raw in value:
        result = item(raw)
        if result:
            cleaned.append(result)
        if len(cleaned) >= max_items:
            break
    return cleaned
