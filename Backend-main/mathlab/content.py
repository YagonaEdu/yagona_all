r"""
The General Mathematics library loaded by `manage.py seed_math_library`.

Every section and topic of the course is listed here; the lessons written so far
are in content_lessons.py. Topics without lessons are shown as "coming soon".

Texts are {"ru", "uz", "en"}; lesson bodies are Russian and Uzbek for now (English
falls back to Russian). LaTeX goes between $...$ (inline) or $$...$$ (display).
"""


def L(ru, uz, en=None):
    value = {"ru": ru, "uz": uz}
    if en:
        value["en"] = en
    return value


def same(text):
    """Formula-only labels read the same in every language."""
    return {"ru": text, "uz": text}


def number(prompt, value, *, hint, explanation, tolerance=None, unit=""):
    answer = {"value": value}
    if tolerance:
        answer["tolerance"] = tolerance
    if unit:
        answer["unit"] = unit
    return {"kind": "number", "prompt": prompt, "answer": answer, "hint": hint, "explanation": explanation}


def roots(prompt, values, *, hint, explanation):
    return {
        "kind": "roots",
        "prompt": prompt,
        "answer": {"values": values, "tolerance": 0.001},
        "hint": hint,
        "explanation": explanation,
    }


def choice(prompt, options, correct, *, explanation, hint=None):
    return {
        "kind": "choice",
        "prompt": prompt,
        "options": [{"id": key, "label": label} for key, label in options],
        "answer": {"option": correct},
        "hint": hint or {},
        "explanation": explanation,
    }


CATEGORIES = [
    {
        "slug": "fundamentals",
        "icon": "calculator",
        "title": L("Основы", "Asoslar", "Fundamentals"),
        "description": L(
            "Числа, дроби, проценты и степени — база для всего остального.",
            "Sonlar, kasrlar, foizlar va darajalar — qolgan hamma narsaning asosi.",
            "Numbers, fractions, percentages and powers — the base for everything else.",
        ),
        "topics": [
            ("number-systems", L("Системы счисления", "Sanoq sistemalari", "Number systems")),
            ("fractions-decimals", L("Обыкновенные и десятичные дроби", "Oddiy va o‘nli kasrlar", "Fractions and decimals")),
            ("percentages", L("Проценты", "Foizlar", "Percentages")),
            ("ratios-proportions", L("Отношения и пропорции", "Nisbat va proporsiya", "Ratios and proportions")),
            ("powers-roots", L("Степени и корни", "Daraja va ildiz", "Powers and roots")),
            ("logarithms", L("Логарифмы", "Logarifmlar", "Logarithms")),
        ],
    },
    {
        "slug": "algebra",
        "icon": "function",
        "title": L("Алгебра", "Algebra", "Algebra"),
        "description": L(
            "Выражения, уравнения, неравенства и функции.",
            "Ifodalar, tenglamalar, tengsizliklar va funksiyalar.",
            "Expressions, equations, inequalities and functions.",
        ),
        "topics": [
            ("algebraic-expressions", L("Алгебраические выражения", "Algebraik ifodalar", "Algebraic expressions")),
            ("linear-equations", L("Линейные уравнения", "Chiziqli tenglamalar", "Linear equations")),
            ("quadratic-equations", L("Квадратные уравнения", "Kvadrat tenglamalar", "Quadratic equations")),
            ("inequalities", L("Неравенства", "Tengsizliklar", "Inequalities")),
            ("functions", L("Функции", "Funksiyalar", "Functions")),
            ("sequences-progressions", L("Последовательности и прогрессии", "Ketma-ketliklar va progressiyalar", "Sequences and progressions")),
        ],
    },
    {
        "slug": "geometry",
        "icon": "triangle",
        "title": L("Геометрия", "Geometriya", "Geometry"),
        "description": L(
            "Фигуры, их свойства, площади и объёмы.",
            "Shakllar, ularning xossalari, yuza va hajmlar.",
            "Shapes, their properties, areas and volumes.",
        ),
        "topics": [
            ("basic-geometry", L("Основы геометрии", "Geometriya asoslari", "Basic geometry")),
            ("triangles", L("Треугольники", "Uchburchaklar", "Triangles")),
            ("circles", L("Окружность и круг", "Aylana va doira", "Circles")),
            ("areas-volumes", L("Площади и объёмы", "Yuza va hajmlar", "Areas and volumes")),
            ("coordinate-geometry", L("Координатная геометрия", "Koordinatalar geometriyasi", "Coordinate geometry")),
        ],
    },
    {
        "slug": "trigonometry",
        "icon": "wave",
        "title": L("Тригонометрия", "Trigonometriya", "Trigonometry"),
        "description": L(
            "Синус, косинус, тангенс, тождества и уравнения.",
            "Sinus, kosinus, tangens, ayniyatlar va tenglamalar.",
            "Sine, cosine, tangent, identities and equations.",
        ),
        "topics": [
            ("sin-cos-tan", L("Синус, косинус, тангенс", "Sinus, kosinus, tangens", "Sine, cosine, tangent")),
            ("trig-identities", L("Тригонометрические тождества", "Trigonometrik ayniyatlar", "Trigonometric identities")),
            ("trig-equations", L("Тригонометрические уравнения", "Trigonometrik tenglamalar", "Trigonometric equations")),
        ],
    },
    {
        "slug": "calculus",
        "icon": "chart",
        "title": L("Математический анализ", "Matematik analiz", "Calculus"),
        "description": L(
            "Пределы, производные и интегралы.",
            "Limitlar, hosilalar va integrallar.",
            "Limits, derivatives and integrals.",
        ),
        "topics": [
            ("limits", L("Пределы", "Limitlar", "Limits")),
            ("derivatives", L("Производные", "Hosilalar", "Derivatives")),
            ("derivative-applications", L("Применение производной", "Hosilaning tatbiqlari", "Applications of derivatives")),
            ("integrals", L("Интегралы", "Integrallar", "Integrals")),
            ("integral-applications", L("Применение интеграла", "Integralning tatbiqlari", "Applications of integrals")),
        ],
    },
    {
        "slug": "linear-algebra",
        "icon": "grid",
        "title": L("Линейная алгебра", "Chiziqli algebra", "Linear algebra"),
        "description": L(
            "Матрицы, определители, системы уравнений и векторы.",
            "Matritsalar, determinantlar, tenglamalar sistemalari va vektorlar.",
            "Matrices, determinants, systems of equations and vectors.",
        ),
        "topics": [
            ("matrices", L("Матрицы", "Matritsalar", "Matrices")),
            ("determinants", L("Определители", "Determinantlar", "Determinants")),
            ("linear-systems", L("Системы линейных уравнений", "Chiziqli tenglamalar sistemalari", "Systems of linear equations")),
            ("vectors", L("Векторы", "Vektorlar", "Vectors")),
        ],
    },
]
