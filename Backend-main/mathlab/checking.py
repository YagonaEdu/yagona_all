"""
Answer checking for maths exercises.

Students type answers the way they write them on paper: "2,5", "-3/4", "75%",
"√2/2", "2√3", "x = 4", "x1 = 2; x2 = -3", "нет корней". Everything is evaluated
by a small whitelisted arithmetic evaluator (never eval), then compared with the
expected value within a tolerance.
"""

import ast
import math
import operator
import re

MAX_INPUT = 120
DEFAULT_TOLERANCE = 1e-6

NO_SOLUTION_WORDS = (
    "нет",
    "нет корней",
    "нет решений",
    "корней нет",
    "решений нет",
    "∅",
    "ø",
    "no",
    "no roots",
    "no solution",
    "no solutions",
    "none",
    "yoq",
    "yo'q",
    "yo‘q",
    "ildiz yoq",
    "ildiz yo'q",
    "ildiz yo‘q",
    "ildizi yoq",
    "ildizi yo'q",
    "ildizi yo‘q",
    "yechim yoq",
    "yechim yo'q",
    "yechim yo‘q",
)


class Verdict:
    CORRECT = "correct"
    WRONG = "wrong"
    # The answer could not be read (typo, letters): not counted as an attempt.
    INVALID = "invalid"


# --- evaluator -------------------------------------------------------------------

_BINARY = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.Pow: operator.pow,
}
_UNARY = {ast.USub: operator.neg, ast.UAdd: operator.pos}
_NAMES = {"pi": math.pi, "e": math.e}


def _eval(node):
    if isinstance(node, ast.Expression):
        return _eval(node.body)
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return float(node.value)
    if isinstance(node, ast.Name) and node.id in _NAMES:
        return _NAMES[node.id]
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY:
        return _UNARY[type(node.op)](_eval(node.operand))
    if isinstance(node, ast.BinOp) and type(node.op) in _BINARY:
        left, right = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and (abs(right) > 64 or abs(left) > 1e6):
            raise ValueError("power too large")
        return _BINARY[type(node.op)](left, right)
    if (
        isinstance(node, ast.Call)
        and isinstance(node.func, ast.Name)
        and node.func.id == "sqrt"
        and len(node.args) == 1
        and not node.keywords
    ):
        value = _eval(node.args[0])
        if value < 0:
            raise ValueError("negative root")
        return math.sqrt(value)
    raise ValueError("unsupported")


def _prepare(text):
    value = (text or "").strip().lower()
    value = value.replace("−", "-").replace("–", "-").replace("—", "-")
    value = value.replace("×", "*").replace("·", "*").replace("÷", "/").replace(":", "/")
    value = value.replace("^", "**").replace("π", "pi")
    value = re.sub(r"\s+", "", value)
    # "x=4", "x1=2", "y=-1" → just the value.
    value = re.sub(r"^[a-zа-я][a-zа-я0-9_₀-₉]*=", "", value)
    value = re.sub(r"(\d),(\d)", r"\1.\2", value)
    value = re.sub(r"√(\d+(?:\.\d+)?)", r"sqrt(\1)", value)
    value = value.replace("√(", "sqrt(")
    # Implicit multiplication: 2sqrt(3), 2pi, 3(4+1), (1+2)(3).
    value = re.sub(r"(\d|\))(?=(sqrt|pi|\())", r"\1*", value)
    return value


def parse_number(text, unit=""):
    """Number from a typed answer, or None when it cannot be read."""
    value = _prepare(text)
    if not value or len(value) > MAX_INPUT:
        return None
    percent = value.endswith("%")
    if percent:
        value = value[:-1]
    if unit == "%":
        percent = False  # "75" and "75%" both mean 75 when the answer is in percent
    try:
        number = _eval(ast.parse(value, mode="eval"))
    except (SyntaxError, ValueError, TypeError, ZeroDivisionError, OverflowError, RecursionError):
        return None
    if not math.isfinite(number):
        return None
    return number / 100 if percent else number


def split_values(text):
    """'x1 = 2; x2 = -3' / '2, -3' / '2 и -3' → ['x1 = 2', 'x2 = -3']; '2,5' stays one value."""
    value = (text or "").strip()
    value = re.sub(r"(\d),(\d)", r"\1.\2", value)
    parts = re.split(r"[;,]|\s+(?:и|va|and|или|yoki|or)\s+", value)
    return [part.strip() for part in parts if part.strip()]


def _close(given, expected, tolerance):
    return abs(given - expected) <= max(tolerance, 1e-9 * max(1.0, abs(expected)))


def _no_solution(text):
    value = re.sub(r"\s+", " ", (text or "").strip().lower()).rstrip(".!")
    return value in NO_SOLUTION_WORDS


# --- public ----------------------------------------------------------------------


def check(kind, answer, given, options=()):
    """Verdict for one answer. `answer` is the exercise's stored answer dict."""
    given = (given or "").strip()[:MAX_INPUT]
    if not given:
        return Verdict.INVALID
    tolerance = float(answer.get("tolerance") or DEFAULT_TOLERANCE)

    if kind == "choice":
        if given not in {str(item.get("id")) for item in options}:
            return Verdict.INVALID
        return Verdict.CORRECT if given == str(answer.get("option")) else Verdict.WRONG

    if kind == "number":
        number = parse_number(given, answer.get("unit", ""))
        if number is None:
            return Verdict.INVALID
        expected = float(answer["value"])
        return Verdict.CORRECT if _close(number, expected, tolerance) else Verdict.WRONG

    if kind == "roots":
        expected = [float(item) for item in answer.get("values", [])]
        if _no_solution(given):
            return Verdict.CORRECT if not expected else Verdict.WRONG
        numbers = [parse_number(part) for part in split_values(given)]
        if not numbers or any(item is None for item in numbers):
            return Verdict.INVALID
        # Order does not matter; a repeated root may be written once (x² = 0 → "0").
        found = sorted(set(round(item, 9) for item in numbers))
        wanted = sorted(set(round(item, 9) for item in expected))
        if len(found) != len(wanted):
            return Verdict.WRONG
        ok = all(_close(a, b, tolerance) for a, b in zip(found, wanted, strict=False))
        return Verdict.CORRECT if ok else Verdict.WRONG

    raise ValueError(f"Unknown exercise kind: {kind}")


def format_number(value):
    value = float(value)
    if value.is_integer():
        return str(int(value))
    return f"{value:.4f}".rstrip("0").rstrip(".")


def expected_text(kind, answer):
    """The correct answer as plain text, shown after a check."""
    if kind == "choice":
        return str(answer.get("option", ""))
    if kind == "number":
        return f"{format_number(answer['value'])}{answer.get('unit', '')}"
    if kind == "roots":
        values = answer.get("values", [])
        return "; ".join(format_number(item) for item in sorted(values)) if values else "∅"
    return ""


def validate_answer(kind, answer, options):
    """Error text for a badly authored exercise, or None (used by admin and the seed)."""
    if kind == "choice":
        ids = [str(item.get("id")) for item in options or []]
        if len(ids) < 2 or len(set(ids)) != len(ids):
            return "Нужно минимум два варианта с разными id."
        if str(answer.get("option")) not in ids:
            return "Правильный вариант должен быть среди вариантов."
        return None
    if kind == "number":
        try:
            float(answer["value"])
        except (KeyError, TypeError, ValueError):
            return "Укажите числовое значение в answer.value."
        return None
    if kind == "roots":
        try:
            [float(item) for item in answer.get("values", [])]
        except (TypeError, ValueError):
            return "answer.values должен быть списком чисел."
        return None
    return "Неизвестный тип задачи."
