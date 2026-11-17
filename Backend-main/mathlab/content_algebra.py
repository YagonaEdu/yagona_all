r"""Starter lessons of the Algebra section (linear and quadratic equations)."""

from .content import L, choice, number, roots, same

ALGEBRA = [
    # --- Linear equations -------------------------------------------------------
    {
        "topic": "linear-equations",
        "slug": "linear-equations-one-variable",
        "minutes": 25,
        "title": L("Линейные уравнения с одной неизвестной", "Bir noma’lumli chiziqli tenglamalar", "Linear equations in one variable"),
        "summary": L(
            r"Уравнения вида $ax+b=0$: как решать и как проверять ответ.",
            r"$ax+b=0$ ko‘rinishidagi tenglamalar: yechish va javobni tekshirish.",
        ),
        "blocks": [
            {
                "kind": "theory",
                "title": L("Как решать", "Qanday yechiladi"),
                "body": L(
                    r"Линейное уравнение с одной неизвестной приводится к виду $ax+b=0$. "
                    r"При $a\ne0$ у него ровно один корень."
                    "\n\n"
                    "1. Раскройте скобки.\n"
                    "2. Перенесите слагаемые с $x$ в одну сторону, числа — в другую, меняя знак.\n"
                    "3. Приведите подобные и разделите на коэффициент при $x$.\n"
                    "4. Проверьте: подставьте корень в исходное уравнение."
                    "\n\n"
                    r"Если после упрощений получилось $0\cdot x=b$, то при $b\ne0$ корней нет, "
                    r"а при $b=0$ подходит любое число.",
                    r"Bir noma’lumli chiziqli tenglama $ax+b=0$ ko‘rinishiga keltiriladi. "
                    r"$a\ne0$ bo‘lganda uning bitta ildizi bor."
                    "\n\n"
                    "1. Qavslarni oching.\n"
                    "2. $x$ qatnashgan qo‘shiluvchilarni bir tomonga, sonlarni ikkinchi tomonga ishorasini o‘zgartirib o‘tkazing.\n"
                    "3. O‘xshash hadlarni ixchamlang va $x$ oldidagi koeffitsiyentga bo‘ling.\n"
                    "4. Tekshiring: ildizni dastlabki tenglamaga qo‘ying."
                    "\n\n"
                    r"Agar soddalashtirgandan so‘ng $0\cdot x=b$ chiqsa, $b\ne0$ da ildiz yo‘q, "
                    r"$b=0$ da esa istalgan son yechim bo‘ladi.",
                ),
            },
            {
                "kind": "formula",
                "title": L("Корень уравнения", "Tenglama ildizi"),
                "body": same(r"ax+b=0\ \Rightarrow\ x=-\frac{b}{a},\quad a\ne0"),
            },
            {
                "kind": "example",
                "title": L("Пример 1. Решите $3x-7=11$", "1-misol. $3x-7=11$ ni yeching"),
                "steps": [
                    L("Переносим $-7$ вправо: $3x=11+7=18$.", "$-7$ ni o‘ngga o‘tkazamiz: $3x=11+7=18$."),
                    L("Делим на 3: $x=6$.", "3 ga bo‘lamiz: $x=6$."),
                    L(r"Проверка: $3\cdot6-7=11$ — верно.", r"Tekshirish: $3\cdot6-7=11$ — to‘g‘ri."),
                ],
            },
            {
                "kind": "example",
                "title": L("Пример 2. Решите $2(x+3)=5x-9$", "2-misol. $2(x+3)=5x-9$ ni yeching"),
                "steps": [
                    L("Раскрываем скобки: $2x+6=5x-9$.", "Qavslarni ochamiz: $2x+6=5x-9$."),
                    L("Переносим: $6+9=5x-2x$, то есть $15=3x$.", "O‘tkazamiz: $6+9=5x-2x$, ya’ni $15=3x$."),
                    same("$x=5$."),
                ],
            },
        ],
        "practice": [
            number(
                L("Решите уравнение $5x+4=29$.", "$5x+4=29$ tenglamani yeching."),
                5,
                hint=L("Сначала перенесите 4 вправо.", "Avval 4 ni o‘ngga o‘tkazing."),
                explanation=same("$5x=25$, $x=5$."),
            ),
            number(
                L("Решите уравнение $7-2x=13$.", "$7-2x=13$ tenglamani yeching."),
                -3,
                hint=L("Следите за знаком при делении на $-2$.", "$-2$ ga bo‘lishda ishoraga e’tibor bering."),
                explanation=same("$-2x=6$, $x=-3$."),
            ),
            number(
                L("Решите уравнение $4(x-1)=2x+6$.", "$4(x-1)=2x+6$ tenglamani yeching."),
                5,
                hint=L("Раскройте скобки: $4x-4$.", "Qavsni oching: $4x-4$."),
                explanation=same("$4x-4=2x+6$, $2x=10$, $x=5$."),
            ),
            number(
                L(r"Решите уравнение $\frac{x}{3}+2=6$.", r"$\frac{x}{3}+2=6$ tenglamani yeching."),
                12,
                hint=same(r"$\frac{x}{3}=4$."),
                explanation=same(r"$\frac{x}{3}=4$, $x=12$."),
            ),
        ],
        "quiz": [
            number(L("Решите $6x=42$.", "$6x=42$ ni yeching."), 7, hint={}, explanation=same("$x=42:6=7$.")),
            number(
                L("Решите $3x+5=x-9$.", "$3x+5=x-9$ ni yeching."),
                -7,
                hint={},
                explanation=same("$2x=-14$, $x=-7$."),
            ),
            choice(
                L("Сколько корней у уравнения $2x+3=2x+5$?", "$2x+3=2x+5$ tenglamaning nechta ildizi bor?"),
                [
                    ("a", L("Один", "Bitta")),
                    ("b", L("Два", "Ikkita")),
                    ("c", L("Нет корней", "Ildizi yo‘q")),
                    ("d", L("Бесконечно много", "Cheksiz ko‘p")),
                ],
                "c",
                explanation=L(
                    r"После переноса получается $0\cdot x=2$ — такого $x$ не существует.",
                    r"O‘tkazgandan so‘ng $0\cdot x=2$ hosil bo‘ladi — bunday $x$ mavjud emas.",
                ),
            ),
            number(
                L(r"Решите $\frac{x+2}{4}=3$.", r"$\frac{x+2}{4}=3$ ni yeching."),
                10,
                hint={},
                explanation=same("$x+2=12$, $x=10$."),
            ),
            number(
                L(r"Решите $0{,}5x-1{,}5=2$.", r"$0{,}5x-1{,}5=2$ ni yeching."),
                7,
                hint={},
                explanation=same(r"$0{,}5x=3{,}5$, $x=7$."),
            ),
        ],
    },
    # --- Quadratic equations ----------------------------------------------------
    {
        "topic": "quadratic-equations",
        "slug": "quadratic-equations-discriminant",
        "minutes": 30,
        "title": L("Квадратные уравнения и дискриминант", "Kvadrat tenglamalar va diskriminant", "Quadratic equations and the discriminant"),
        "summary": L(
            "Формула корней, число решений и теорема Виета.",
            "Ildizlar formulasi, yechimlar soni va Viyet teoremasi.",
        ),
        "blocks": [
            {
                "kind": "theory",
                "title": L("Дискриминант", "Diskriminant"),
                "body": L(
                    r"Квадратное уравнение имеет вид $ax^2+bx+c=0$, где $a\ne0$. "
                    r"Число корней определяет **дискриминант** $D=b^2-4ac$:"
                    "\n\n"
                    "- $D>0$ — два разных корня;\n"
                    "- $D=0$ — один корень (два совпавших);\n"
                    "- $D<0$ — действительных корней нет."
                    "\n\n"
                    r"**Теорема Виета**: сумма корней равна $-\frac{b}{a}$, произведение — $\frac{c}{a}$.",
                    r"Kvadrat tenglama $ax^2+bx+c=0$ ko‘rinishida bo‘ladi, bunda $a\ne0$. "
                    r"Ildizlar sonini **diskriminant** $D=b^2-4ac$ belgilaydi:"
                    "\n\n"
                    "- $D>0$ — ikkita har xil ildiz;\n"
                    "- $D=0$ — bitta ildiz (ikkita ustma-ust tushgan);\n"
                    "- $D<0$ — haqiqiy ildizlar yo‘q."
                    "\n\n"
                    r"**Viyet teoremasi**: ildizlar yig‘indisi $-\frac{b}{a}$ ga, ko‘paytmasi $\frac{c}{a}$ ga teng.",
                ),
            },
            {"kind": "formula", "title": L("Дискриминант", "Diskriminant"), "body": same(r"D=b^2-4ac")},
            {"kind": "formula", "title": L("Корни", "Ildizlar"), "body": same(r"x_{1,2}=\frac{-b\pm\sqrt{D}}{2a}")},
            {
                "kind": "formula",
                "title": L("Теорема Виета", "Viyet teoremasi"),
                "body": same(r"x_1+x_2=-\frac{b}{a},\qquad x_1\cdot x_2=\frac{c}{a}"),
            },
            {
                "kind": "example",
                "title": L("Пример 1. Решите $x^2-5x+6=0$", "1-misol. $x^2-5x+6=0$ ni yeching"),
                "steps": [
                    same("$a=1$, $b=-5$, $c=6$."),
                    same(r"$D=(-5)^2-4\cdot1\cdot6=25-24=1$."),
                    same(r"$x=\frac{5\pm1}{2}$: $x_1=3$, $x_2=2$."),
                ],
            },
            {
                "kind": "example",
                "title": L("Пример 2. Решите $2x^2+4x+2=0$", "2-misol. $2x^2+4x+2=0$ ni yeching"),
                "steps": [
                    L(r"$D=4^2-4\cdot2\cdot2=0$ — один корень.", r"$D=4^2-4\cdot2\cdot2=0$ — bitta ildiz."),
                    same(r"$x=\frac{-4}{2\cdot2}=-1$."),
                ],
            },
            {
                "kind": "note",
                "title": L("Как вводить ответ", "Javobni qanday yozish"),
                "body": L(
                    "Корни записывайте через точку с запятой: `2; 5`. Если корней нет — напишите «нет корней».",
                    "Ildizlarni nuqtali vergul bilan yozing: `2; 5`. Ildiz bo‘lmasa — «ildizi yo‘q» deb yozing.",
                ),
            },
        ],
        "practice": [
            roots(
                L("Решите $x^2-7x+10=0$.", "$x^2-7x+10=0$ ni yeching."),
                [2, 5],
                hint=same(r"$D=49-40=9$."),
                explanation=L(r"$x=\frac{7\pm3}{2}$: $2$ и $5$.", r"$x=\frac{7\pm3}{2}$: $2$ va $5$."),
            ),
            roots(
                L("Решите $x^2-9=0$.", "$x^2-9=0$ ni yeching."),
                [-3, 3],
                hint=same("$x^2=9$."),
                explanation=same(r"$x=\pm3$."),
            ),
            roots(
                L("Решите $x^2+4x+5=0$.", "$x^2+4x+5=0$ ni yeching."),
                [],
                hint=L("Посчитайте дискриминант.", "Diskriminantni hisoblang."),
                explanation=L(r"$D=16-20=-4<0$ — корней нет.", r"$D=16-20=-4<0$ — ildizi yo‘q."),
            ),
            roots(
                L("Решите $3x^2-12x=0$.", "$3x^2-12x=0$ ni yeching."),
                [0, 4],
                hint=L("Вынесите $3x$ за скобки.", "$3x$ ni qavsdan tashqariga chiqaring."),
                explanation=L(r"$3x(x-4)=0$: $x=0$ или $x=4$.", r"$3x(x-4)=0$: $x=0$ yoki $x=4$."),
            ),
        ],
        "quiz": [
            number(
                L("Найдите дискриминант уравнения $x^2+3x-4=0$.", "$x^2+3x-4=0$ tenglamaning diskriminantini toping."),
                25,
                hint={},
                explanation=same(r"$D=3^2-4\cdot1\cdot(-4)=9+16=25$."),
            ),
            roots(
                L("Решите $x^2+2x-15=0$.", "$x^2+2x-15=0$ ni yeching."),
                [-5, 3],
                hint={},
                explanation=L(r"$D=64$, $x=\frac{-2\pm8}{2}$: $3$ и $-5$.", r"$D=64$, $x=\frac{-2\pm8}{2}$: $3$ va $-5$."),
            ),
            choice(
                L("Сколько корней у уравнения $x^2-6x+9=0$?", "$x^2-6x+9=0$ tenglamaning nechta ildizi bor?"),
                [("a", L("Два", "Ikkita")), ("b", L("Один", "Bitta")), ("c", L("Ни одного", "Birorta ham yo‘q"))],
                "b",
                explanation=same(r"$D=36-36=0$, $x=3$."),
            ),
            roots(
                L("Решите $2x^2-x-1=0$.", "$2x^2-x-1=0$ ni yeching."),
                [-0.5, 1],
                hint={},
                explanation=L(
                    r"$D=1+8=9$, $x=\frac{1\pm3}{4}$: $1$ и $-0{,}5$.",
                    r"$D=1+8=9$, $x=\frac{1\pm3}{4}$: $1$ va $-0{,}5$.",
                ),
            ),
            choice(
                L("Чему равна сумма корней уравнения $x^2-8x+12=0$?", "$x^2-8x+12=0$ tenglama ildizlarining yig‘indisi nechaga teng?"),
                [("a", same("$-8$")), ("b", same("$8$")), ("c", same("$12$")), ("d", same("$-12$"))],
                "b",
                explanation=L(
                    r"По теореме Виета $x_1+x_2=-\frac{b}{a}=8$ (корни 2 и 6).",
                    r"Viyet teoremasiga ko‘ra $x_1+x_2=-\frac{b}{a}=8$ (ildizlar 2 va 6).",
                ),
            ),
        ],
    },
]
