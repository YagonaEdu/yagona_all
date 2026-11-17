"""Yagona Lab: exact maths for Yagona AI, like a calculator the tutor must trust.

Before the model answers, equations and expressions in the student's message are solved
here exactly (fractions, a whitelisted AST — no eval): linear and quadratic equations in x
and plain arithmetic. The results go to the model as verified facts and to the app as a
«Yagona Lab» card, so a slip of the model cannot reach the student as a wrong number.
"""

import math
import re
from fractions import Fraction

from .generator import _evaluate, _side

MAX_ITEMS = 3
_CANDIDATE = re.compile(r"[0-9xX().+\-−–*/^·:×÷²³√= ]{3,}")
_REPLACE = {
    "−": "-",
    "–": "-",
    "×": "*",
    "·": "*",
    "÷": "/",
    ":": "/",
    "²": "^2",
    "³": "^3",
    "X": "x",
}


def _normalize(text):
    for old, new in _REPLACE.items():
        text = text.replace(old, new)
    return re.sub(r"\s+", " ", text).strip(" =+*/")


def _frac(value):
    if value.denominator == 1:
        return str(value.numerator)
    sign = "-" if value < 0 else ""
    return f"{sign}\\frac{{{abs(value.numerator)}}}{{{value.denominator}}}"


def _tex(expr):
    """Readable LaTeX for what the student typed."""
    tex = expr.replace("*", " \\cdot ").replace("^2", "^{2}").replace("^3", "^{3}")
    return re.sub(r"(\d) \\cdot x", r"\1x", tex)


def _poly(tree_left, tree_right):
    """Coefficients (a, b, c) of left - right as a*x^2 + b*x + c, or None if not degree <= 2."""

    def f(x):
        return _evaluate(tree_left, Fraction(x)) - _evaluate(tree_right, Fraction(x))

    values = [f(x) for x in range(4)]
    c = values[0]
    a = (values[2] - 2 * values[1] + values[0]) / 2
    b = values[1] - c - a
    if a * 9 + b * 3 + c != values[3]:  # degree 3 or more
        return None
    return a, b, c


def solve_equation(expr):
    if expr.count("=") != 1 or "x" not in expr:
        return None
    left, right = expr.split("=")
    try:
        coefficients = _poly(_side(left), _side(right))
    except (ValueError, SyntaxError, ZeroDivisionError, TypeError):
        return None
    if coefficients is None:
        return None
    a, b, c = coefficients
    if a == 0:
        if b == 0:
            result = "x \\in \\mathbb{R}" if c == 0 else "\\varnothing"
            return {"kind": "equation", "input": _tex(expr), "result": result, "steps": []}
        root = -c / b
        return {
            "kind": "equation",
            "input": _tex(expr),
            "result": f"x = {_frac(root)}",
            "steps": [f"{_frac(b)}x = {_frac(-c)}", f"x = {_frac(root)}"],
        }
    discriminant = b * b - 4 * a * c
    steps = [
        f"a = {_frac(a)},\\ b = {_frac(b)},\\ c = {_frac(c)}",
        f"D = b^2 - 4ac = {_frac(discriminant)}",
    ]
    if discriminant < 0:
        return {
            "kind": "quadratic",
            "input": _tex(expr),
            "result": "\\varnothing\\ (D < 0)",
            "steps": steps,
        }
    root = _exact_sqrt(discriminant)
    if root is not None:
        x1, x2 = sorted({(-b - root) / (2 * a), (-b + root) / (2 * a)})
        result = f"x = {_frac(x1)}" if x1 == x2 else f"x_1 = {_frac(x1)},\\ x_2 = {_frac(x2)}"
    else:
        result = f"x = \\frac{{{_frac(-b)} \\pm \\sqrt{{{_frac(discriminant)}}}}}{{{_frac(2 * a)}}}"
        approx = sorted((float(-b) - s * math.sqrt(discriminant)) / float(2 * a) for s in (1, -1))
        result += f" \\approx {approx[0]:.3f};\\ {approx[1]:.3f}"
    return {"kind": "quadratic", "input": _tex(expr), "result": result, "steps": steps}


def _exact_sqrt(value):
    if value < 0:
        return None
    top, bottom = math.isqrt(value.numerator), math.isqrt(value.denominator)
    if top * top == value.numerator and bottom * bottom == value.denominator:
        return Fraction(top, bottom)
    return None


def evaluate(expr):
    if "=" in expr or "x" in expr or not re.search(r"\d\s*[-+*/^]\s*[\d(]", expr):
        return None
    try:
        value = _evaluate(_side(expr), Fraction(0))
    except (ValueError, SyntaxError, ZeroDivisionError, TypeError):
        return None
    result = _frac(value)
    if value.denominator != 1:
        result += f" \\approx {float(value):.4g}"
    return {"kind": "arithmetic", "input": _tex(expr), "result": result, "steps": []}


def run(text):
    """Every equation or expression found in the text, solved exactly (at most 3)."""
    found, seen = [], set()
    for match in _CANDIDATE.finditer(str(text or "")):
        expr = _normalize(match.group(0))
        if len(expr) < 3 or expr in seen or not re.search(r"\d", expr):
            continue
        seen.add(expr)
        item = solve_equation(expr) or evaluate(expr)
        if item:
            found.append(item)
        if len(found) >= MAX_ITEMS:
            break
    return found
