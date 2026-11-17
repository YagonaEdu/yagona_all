"""AI-generator: homework built around the topics a student or a group gets wrong.

Weak topics come from MistakeRecord (AI notebook checks). The teacher may add or replace
topics. The model writes tasks with answers and hints; the teacher saves them as a draft
homework through the usual /homeworks API, so nothing reaches students unreviewed.
"""

import ast
import json
import random
import re
from collections import Counter
from datetime import timedelta
from fractions import Fraction

from django.db.models import Count
from django.utils import timezone

from academics.models import Enrollment

from .models import MistakeRecord
from .notebook import LANGUAGES, WEAK_TOPICS_DAYS
from .parsing import clean_choice, clean_list, clean_str

DIFFICULTIES = ("easy", "medium", "hard")
MIN_TASKS, MAX_TASKS = 3, 10


def group_weak_topics(group, *, limit=5, days=WEAK_TOPICS_DAYS):
    """Most frequent mistake topics in this group's own checks (not other subjects')."""
    since = timezone.now() - timedelta(days=days)
    students = Enrollment.objects.filter(group=group, status=Enrollment.Status.ACTIVE).values(
        "student_id"
    )
    rows = (
        MistakeRecord.objects.filter(
            tenant_id=group.tenant_id,
            student_id__in=students,
            notebook_check__group=group,
            created_at__gte=since,
        )
        .exclude(topic="")
        .values("topic")
        .annotate(count=Count("id"), students=Count("student_id", distinct=True))
        .order_by("-count")[:limit]
    )
    return [
        {"topic": row["topic"], "count": row["count"], "students": row["students"]} for row in rows
    ]


def mistake_types(topics, *, students, tenant_id, group=None, days=WEAK_TOPICS_DAYS):
    """Most common mistake kinds per topic, so tasks aim at the actual slip (e.g. signs)."""
    since = timezone.now() - timedelta(days=days)
    records = MistakeRecord.objects.filter(
        tenant_id=tenant_id,
        student_id__in=students,
        topic__in=topics,
        created_at__gte=since,
    )
    if group is not None:
        records = records.filter(notebook_check__group=group)
    counter = Counter(records.values_list("mistake_type", flat=True))
    return [kind for kind, _count in counter.most_common(3)]


SYSTEM_PROMPT = """You are a teacher's assistant in an education centre in Uzbekistan.
Write {count} practice tasks for {who} on these weak topics: {topics}.
Typical mistakes seen: {mistakes}. Aim tasks at those mistakes, from easier to harder,
difficulty "{difficulty}". Subject/course: {course}. Write everything in {language}.
Every task must be self-contained and solvable on paper; give the exact answer and a
one-line hint that does not reveal the answer. Use plain text math (x^2, sqrt(x), 3/4).
Return ONLY JSON: {{"title": str, "intro": str (1 sentence for students),
"tasks": [{{"text": str, "answer": str, "hint": str, "topic": str}}]}}"""


def build_prompt(*, topics, mistakes, count, difficulty, language, course, for_group):
    system = SYSTEM_PROMPT.format(
        count=count,
        who="a group of students" if for_group else "one student",
        topics=", ".join(topics),
        mistakes=", ".join(mistakes) or "not known",
        difficulty=difficulty,
        course=course or "not given",
        language=LANGUAGES[language],
    )
    prompt = "<topics>\n" + json.dumps(topics, ensure_ascii=False) + "\n</topics>"
    return prompt, system


def _task(raw):
    if not isinstance(raw, dict):
        return None

    # Models rename keys now and then ("question", "problem"…): accept the usual ones.
    def pick(*keys):
        return next((raw[key] for key in keys if raw.get(key)), None)

    text = clean_str(pick("text", "task", "question", "problem", "exercise", "prompt"), 500)
    if not text:
        return None
    return {
        "text": text,
        "answer": clean_str(pick("answer", "solution", "correct_answer", "result"), 200),
        "hint": clean_str(pick("hint", "tip", "help"), 200),
        "topic": clean_str(raw.get("topic"), 80),
    }


def normalize(raw, *, topics, count, language):
    raw = raw if isinstance(raw, dict) else {}
    tasks = clean_list(
        raw.get("tasks") or raw.get("exercises") or raw.get("problems") or raw.get("questions"),
        count,
        _task,
    )
    return {
        "title": clean_str(raw.get("title"), 120) or TITLE[language].format(topic=topics[0]),
        "intro": clean_str(raw.get("intro"), 300),
        "tasks": [verify(task) for task in tasks],
    }


# --- template / demo ---------------------------------------------------------------------------

TITLE = {
    "uz": "Mustahkamlash: {topic}",
    "ru": "Закрепление: {topic}",
    "en": "Practice: {topic}",
}
INTRO = {
    "uz": "Har bir masalani daftarga yeching va javobni tekshiring.",
    "ru": "Решите каждую задачу в тетради и проверьте ответ подстановкой.",
    "en": "Solve each task in your notebook and check the answer.",
}
EQUATION = {
    "uz": "Tenglamani yeching: {eq}",
    "ru": "Решите уравнение: {eq}",
    "en": "Solve the equation: {eq}",
}
EQ_HINT = {
    "uz": "Hadni tenglikning narigi tomoniga o‘tkazganda ishorasini almashtiring.",
    "ru": "При переносе слагаемого через знак «=» меняйте его знак.",
    "en": "Change the sign when moving a term across the equals sign.",
}
GENERIC = {
    "uz": "«{topic}» bo‘yicha {n}-mashq: darsdagi namunaga o‘xshash misol tuzing va yeching.",
    "ru": "Упражнение {n} по теме «{topic}»: составьте и решите пример по образцу из урока.",
    "en": "Exercise {n} on “{topic}”: write and solve an example like the one from class.",
}
GENERIC_HINT = {
    "uz": "Darsdagi namunani qayta ko‘rib chiqing.",
    "ru": "Посмотрите разобранный на уроке пример.",
    "en": "Look at the worked example from class.",
}
EQUATION_WORDS = ("tenglama", "уравнен", "equation")


def _equation(rng):
    """a·x + b = c·x + d with an integer root, written as a student would see it."""
    x = rng.randint(-6, 12)
    a, c = rng.sample([2, 3, 4, 5, 6, 7], 2)
    b = rng.choice([-9, -7, -5, -3, 3, 4, 5, 8])
    d = a * x + b - c * x

    def side(k, m):
        return f"{k}x {'+' if m >= 0 else '−'} {abs(m)}"

    return f"{side(a, b)} = {side(c, d)}", f"x = {x}"


def template_is_useful(topics):
    """Rule-based tasks are real only for equations; other topics need the model."""
    return any(word in topic.lower() for topic in topics for word in EQUATION_WORDS)


def template(topics, *, count, language, seed=None):
    rng = random.Random(seed)
    tasks = []
    for index in range(count):
        topic = topics[index % len(topics)]
        if any(word in topic.lower() for word in EQUATION_WORDS):
            eq, answer = _equation(rng)
            tasks.append(
                {
                    "text": EQUATION[language].format(eq=eq),
                    "answer": answer,
                    "hint": EQ_HINT[language],
                    "topic": topic,
                }
            )
        else:
            tasks.append(
                {
                    "text": GENERIC[language].format(topic=topic, n=index + 1),
                    "answer": "",
                    "hint": GENERIC_HINT[language],
                    "topic": topic,
                }
            )
    return {
        "title": TITLE[language].format(topic=topics[0]),
        "intro": INTRO[language],
        "tasks": tasks,
    }


def homework_description(result):
    """Text for the homework card: tasks without answers (answers stay with the teacher)."""
    lines = [result["intro"]] if result.get("intro") else []
    lines += [f"{index}. {task['text']}" for index, task in enumerate(result["tasks"], start=1)]
    return "\n".join(lines)


def answer_key(result):
    return "; ".join(
        f"{index}) {task['answer']}"
        for index, task in enumerate(result["tasks"], start=1)
        if task.get("answer")
    )


def pick_difficulty(value):
    return clean_choice(value, DIFFICULTIES, "medium")


# --- checking the model's answers -------------------------------------------------------------
# Language models slip on arithmetic. For a linear equation in x the root is computed exactly
# here (fractions, a whitelisted AST — no eval) and a wrong answer is replaced and flagged.


_EQUATION = re.compile(r"([0-9xX().+\-−*/^ ·]+=[0-9xX().+\-−*/^ ·]+)")
_IMPLICIT = [
    (re.compile(r"(\d|\))\s*(x|\()"), r"\1*\2"),  # 3x, 3(…), )(… → explicit *
    (re.compile(r"(x)\s*(\()"), r"\1*\2"),
]


def _prepare(side):
    text = side.replace("−", "-").replace("·", "*").replace(":", "/").replace("X", "x")
    text = text.replace("^", "**").strip()
    for pattern, repl in _IMPLICIT:
        while pattern.search(text):
            text = pattern.sub(repl, text)
    return text


_ALLOWED = (
    ast.Expression,
    ast.BinOp,
    ast.UnaryOp,
    ast.Constant,
    ast.Name,
    ast.Load,
    ast.Add,
    ast.Sub,
    ast.Mult,
    ast.Div,
    ast.USub,
    ast.UAdd,
    ast.Pow,
)


def _evaluate(node, x):
    if isinstance(node, ast.Expression):
        return _evaluate(node.body, x)
    if isinstance(node, ast.Constant) and isinstance(node.value, int | float):
        return Fraction(str(node.value))
    if isinstance(node, ast.Name) and node.id == "x":
        return x
    if isinstance(node, ast.UnaryOp):
        value = _evaluate(node.operand, x)
        return -value if isinstance(node.op, ast.USub) else value
    if isinstance(node, ast.BinOp):
        left, right = _evaluate(node.left, x), _evaluate(node.right, x)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            return left / right
        if isinstance(node.op, ast.Pow) and right.denominator == 1 and 0 <= right <= 3:
            return left ** int(right)
    raise ValueError("unsupported")


def _side(text):
    tree = ast.parse(_prepare(text), mode="eval")
    if not all(isinstance(node, _ALLOWED) for node in ast.walk(tree)):
        raise ValueError("unsupported")
    return tree


NO_SOLUTION, ALL_X = "∅", "x ∈ ℝ"


def linear_root(equation):
    """Exact root of a linear equation in x, or None when it is not one."""
    if equation.count("=") != 1:
        return None
    try:
        left, right = (_side(part) for part in equation.split("="))

        def f(x):
            return _evaluate(left, x) - _evaluate(right, x)

        f0, f1, f2 = f(Fraction(0)), f(Fraction(1)), f(Fraction(2))
    except (ValueError, SyntaxError, ZeroDivisionError, TypeError):
        return None
    slope = f1 - f0
    if f2 - f1 != slope:  # not linear
        return None
    if slope == 0:  # x cancels out: no solution, or every x is one
        return ALL_X if f0 == 0 else NO_SOLUTION
    return -f0 / slope


def _fmt_fraction(value):
    return (
        str(value.numerator) if value.denominator == 1 else f"{value.numerator}/{value.denominator}"
    )


def _answer_value(answer):
    match = re.search(r"x\s*=\s*(-|−)?\s*(\d+(?:[.,]\d+)?(?:/\d+)?)", answer or "")
    if not match:
        return None
    number = match.group(2).replace(",", ".")
    value = Fraction(number) if "/" in number else Fraction(str(float(number)))
    return -value if match.group(1) else value


def verify(task):
    """Adds verified: True / False(corrected) / None(not checkable) to a task."""
    if "verified" in task:  # already checked: keep the correction flag
        return task
    found = _EQUATION.search(task.get("text", ""))
    root = linear_root(found.group(1)) if found and "x" in found.group(1).lower() else None
    if root is None:
        return {**task, "verified": None}
    if root in (NO_SOLUTION, ALL_X):
        answer = (task.get("answer") or "").replace(" ", "")
        if root.replace(" ", "") in answer or (root == NO_SOLUTION and "x=" not in answer):
            return {**task, "answer": root, "verified": True}
        return {**task, "answer": root, "verified": False, "ai_answer": task.get("answer", "")}
    given = _answer_value(task.get("answer"))
    if given is not None and given == root:
        return {**task, "verified": True}
    return {
        **task,
        "answer": f"x = {_fmt_fraction(root)}",
        "verified": False,
        "ai_answer": task.get("answer", ""),
    }
