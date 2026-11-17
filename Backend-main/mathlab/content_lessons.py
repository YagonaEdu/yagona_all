r"""Starter lessons of the Fundamentals section (fractions, percentages, powers)."""

from .content import L, choice, number, same

FUNDAMENTALS = [
    # --- Fractions --------------------------------------------------------------
    {
        "topic": "fractions-decimals",
        "slug": "fractions-operations",
        "minutes": 20,
        "title": L("Действия с обыкновенными дробями", "Oddiy kasrlar ustida amallar", "Operations with fractions"),
        "summary": L(
            "Сложение, вычитание, умножение и деление дробей.",
            "Kasrlarni qo‘shish, ayirish, ko‘paytirish va bo‘lish.",
        ),
        "blocks": [
            {
                "kind": "theory",
                "title": L("Что такое дробь", "Kasr nima"),
                "body": L(
                    r"Дробь $\frac{a}{b}$ означает, что целое разделили на $b$ равных частей и взяли $a$ из них. "
                    r"$a$ — **числитель**, $b$ — **знаменатель**, $b \ne 0$."
                    "\n\n"
                    "Чтобы **сложить или вычесть** дроби, их приводят к общему знаменателю — удобнее всего "
                    "к наименьшему общему кратному знаменателей. **Умножают** дроби так: числитель на числитель, "
                    "знаменатель на знаменатель. **Делят** — умножая на перевёрнутую вторую дробь. "
                    "Ответ всегда сокращают.",
                    r"$\frac{a}{b}$ kasr butunni $b$ ta teng bo‘lakka bo‘lib, ulardan $a$ tasini olganimizni bildiradi. "
                    r"$a$ — **surat**, $b$ — **maxraj**, $b \ne 0$."
                    "\n\n"
                    "Kasrlarni **qo‘shish yoki ayirish** uchun ular umumiy maxrajga keltiriladi — eng qulayi "
                    "maxrajlarning eng kichik umumiy karralisiga. Kasrlar **ko‘paytirilganda** surat suratga, "
                    "maxraj maxrajga ko‘paytiriladi. **Bo‘lishda** birinchi kasr ikkinchisining teskarisiga "
                    "ko‘paytiriladi. Javob doim qisqartiriladi.",
                ),
            },
            {"kind": "formula", "title": L("Сложение", "Qo‘shish"), "body": same(r"\frac{a}{b}+\frac{c}{d}=\frac{ad+bc}{bd}")},
            {"kind": "formula", "title": L("Умножение", "Ko‘paytirish"), "body": same(r"\frac{a}{b}\cdot\frac{c}{d}=\frac{ac}{bd}")},
            {
                "kind": "formula",
                "title": L("Деление", "Bo‘lish"),
                "body": same(r"\frac{a}{b}:\frac{c}{d}=\frac{a}{b}\cdot\frac{d}{c}=\frac{ad}{bc}"),
            },
            {
                "kind": "example",
                "title": L(r"Пример 1. Вычислите $\frac{2}{3}+\frac{1}{4}$", r"1-misol. $\frac{2}{3}+\frac{1}{4}$ ni hisoblang"),
                "steps": [
                    L("Общий знаменатель чисел 3 и 4 — это 12.", "3 va 4 ning umumiy maxraji — 12."),
                    same(r"$\frac{2}{3}=\frac{8}{12}$, $\frac{1}{4}=\frac{3}{12}$."),
                    L(r"$\frac{8}{12}+\frac{3}{12}=\frac{11}{12}$ — сократить нельзя.", r"$\frac{8}{12}+\frac{3}{12}=\frac{11}{12}$ — qisqarmaydi."),
                ],
            },
            {
                "kind": "example",
                "title": L(r"Пример 2. Вычислите $\frac{3}{4}:\frac{9}{8}$", r"2-misol. $\frac{3}{4}:\frac{9}{8}$ ni hisoblang"),
                "steps": [
                    L(r"Заменяем деление умножением на $\frac{8}{9}$.", r"Bo‘lishni $\frac{8}{9}$ ga ko‘paytirish bilan almashtiramiz."),
                    same(r"$\frac{3}{4}\cdot\frac{8}{9}=\frac{24}{36}$."),
                    L(r"Сокращаем на 12: $\frac{24}{36}=\frac{2}{3}$.", r"12 ga qisqartiramiz: $\frac{24}{36}=\frac{2}{3}$."),
                ],
            },
            {
                "kind": "note",
                "title": L("Как вводить ответ", "Javobni qanday yozish"),
                "body": L(
                    "Дробь можно ввести как `5/6` или десятичной записью `0,83`.",
                    "Kasrni `5/6` ko‘rinishida yoki o‘nli kasr `0,83` shaklida yozish mumkin.",
                ),
            },
        ],
        "practice": [
            number(
                L(r"Вычислите $\frac{1}{2}+\frac{1}{3}$.", r"$\frac{1}{2}+\frac{1}{3}$ ni hisoblang."),
                5 / 6,
                tolerance=0.005,
                hint=L("Общий знаменатель — 6.", "Umumiy maxraj — 6."),
                explanation=same(r"$\frac{1}{2}+\frac{1}{3}=\frac{3}{6}+\frac{2}{6}=\frac{5}{6}$."),
            ),
            number(
                L(r"Вычислите $\frac{3}{5}\cdot\frac{10}{9}$.", r"$\frac{3}{5}\cdot\frac{10}{9}$ ni hisoblang."),
                2 / 3,
                tolerance=0.005,
                hint=L("Перемножьте числители и знаменатели, затем сократите.", "Surat va maxrajlarni ko‘paytiring, so‘ng qisqartiring."),
                explanation=same(r"$\frac{3\cdot10}{5\cdot9}=\frac{30}{45}=\frac{2}{3}$."),
            ),
            number(
                L(r"Вычислите $\frac{5}{6}-\frac{1}{4}$.", r"$\frac{5}{6}-\frac{1}{4}$ ni hisoblang."),
                7 / 12,
                tolerance=0.005,
                hint=L("Наименьший общий знаменатель — 12.", "Eng kichik umumiy maxraj — 12."),
                explanation=same(r"$\frac{10}{12}-\frac{3}{12}=\frac{7}{12}$."),
            ),
        ],
        "quiz": [
            choice(
                L(r"Чему равно $\frac{2}{5}+\frac{1}{5}$?", r"$\frac{2}{5}+\frac{1}{5}$ nechaga teng?"),
                [("a", same(r"$\frac{3}{10}$")), ("b", same(r"$\frac{3}{5}$")), ("c", same(r"$\frac{2}{25}$")), ("d", same(r"$\frac{3}{25}$"))],
                "b",
                explanation=L(
                    "Знаменатели одинаковые — складываем только числители: $2+1=3$.",
                    "Maxrajlar bir xil — faqat suratlar qo‘shiladi: $2+1=3$.",
                ),
            ),
            number(
                L(r"Вычислите $\frac{7}{8}-\frac{3}{8}$.", r"$\frac{7}{8}-\frac{3}{8}$ ni hisoblang."),
                0.5,
                hint={},
                explanation=same(r"$\frac{4}{8}=\frac{1}{2}$."),
            ),
            number(
                L(r"Вычислите $\frac{4}{7}:\frac{2}{21}$.", r"$\frac{4}{7}:\frac{2}{21}$ ni hisoblang."),
                6,
                hint={},
                explanation=same(r"$\frac{4}{7}\cdot\frac{21}{2}=\frac{84}{14}=6$."),
            ),
            choice(
                L(r"Какая дробь равна $0{,}75$?", r"Qaysi kasr $0{,}75$ ga teng?"),
                [("a", same(r"$\frac{3}{5}$")), ("b", same(r"$\frac{7}{10}$")), ("c", same(r"$\frac{3}{4}$")), ("d", same(r"$\frac{4}{3}$"))],
                "c",
                explanation=same(r"$0{,}75=\frac{75}{100}=\frac{3}{4}$."),
            ),
            number(
                L(r"Вычислите $1\frac{1}{2}\cdot\frac{2}{3}$.", r"$1\frac{1}{2}\cdot\frac{2}{3}$ ni hisoblang."),
                1,
                hint={},
                explanation=same(r"$1\frac{1}{2}=\frac{3}{2}$, $\frac{3}{2}\cdot\frac{2}{3}=1$."),
            ),
        ],
    },
    # --- Percentages ------------------------------------------------------------
    {
        "topic": "percentages",
        "slug": "percentages-basics",
        "minutes": 20,
        "title": L("Проценты: три основные задачи", "Foizlar: uchta asosiy masala", "Percentages: three basic problems"),
        "summary": L(
            "Процент от числа, число по его проценту и изменение в процентах.",
            "Sonning foizi, foiziga ko‘ra sonni topish va foizdagi o‘zgarish.",
        ),
        "blocks": [
            {
                "kind": "theory",
                "title": L("Что такое процент", "Foiz nima"),
                "body": L(
                    r"**Процент** — сотая часть числа: $1\% = \frac{1}{100} = 0{,}01$."
                    "\n\n"
                    r"- Чтобы найти $p\%$ от числа $a$, умножают $a$ на $\frac{p}{100}$."
                    "\n"
                    r"- Если $p\%$ числа равны $b$, то само число равно $b:\frac{p}{100}$."
                    "\n"
                    "- Изменение в процентах всегда считают **от исходного** значения.",
                    r"**Foiz** — sonning yuzdan bir qismi: $1\% = \frac{1}{100} = 0{,}01$."
                    "\n\n"
                    r"- $a$ sonning $p\%$ ini topish uchun $a$ ni $\frac{p}{100}$ ga ko‘paytiramiz."
                    "\n"
                    r"- Agar sonning $p\%$ i $b$ ga teng bo‘lsa, sonning o‘zi $b:\frac{p}{100}$ ga teng."
                    "\n"
                    "- Foizdagi o‘zgarish doim **boshlang‘ich** qiymatga nisbatan hisoblanadi.",
                ),
            },
            {"kind": "formula", "title": L(r"$p\%$ от числа $a$", r"$a$ sonning $p\%$ i"), "body": same(r"a\cdot\frac{p}{100}")},
            {"kind": "formula", "title": L(r"Число, $p\%$ которого равны $b$", r"$p\%$ i $b$ ga teng son"), "body": same(r"b:\frac{p}{100}")},
            {
                "kind": "formula",
                "title": L("Изменение в процентах", "Foizdagi o‘zgarish"),
                "body": L(
                    r"\frac{\text{новое}-\text{старое}}{\text{старое}}\cdot 100\%",
                    r"\frac{\text{yangi}-\text{eski}}{\text{eski}}\cdot 100\%",
                ),
            },
            {
                "kind": "example",
                "title": L(r"Пример 1. Найдите $15\%$ от 240", r"1-misol. 240 ning $15\%$ ini toping"),
                "steps": [same(r"$15\% = 0{,}15$."), same(r"$240\cdot0{,}15=36$.")],
            },
            {
                "kind": "example",
                "title": L(
                    "Пример 2. Цена выросла с 80 000 до 92 000 сумов. На сколько процентов?",
                    "2-misol. Narx 80 000 so‘mdan 92 000 so‘mga oshdi. Necha foizga?",
                ),
                "steps": [
                    L(r"Рост: $92\,000-80\,000=12\,000$.", r"O‘sish: $92\,000-80\,000=12\,000$."),
                    same(r"$\frac{12\,000}{80\,000}\cdot100\%=15\%$."),
                ],
            },
        ],
        "practice": [
            number(
                L(r"Найдите $20\%$ от 350.", r"350 ning $20\%$ ini toping."),
                70,
                hint=same(r"$20\% = 0{,}2$."),
                explanation=same(r"$350\cdot0{,}2=70$."),
            ),
            number(
                L(r"$30\%$ числа равны 45. Найдите число.", r"Sonning $30\%$ i 45 ga teng. Sonni toping."),
                150,
                hint=L(r"Разделите 45 на $0{,}3$.", r"45 ni $0{,}3$ ga bo‘ling."),
                explanation=same(r"$45:0{,}3=150$."),
            ),
            number(
                L(
                    "Цена снизилась с 50 000 до 40 000 сумов. На сколько процентов?",
                    "Narx 50 000 so‘mdan 40 000 so‘mga tushdi. Necha foizga?",
                ),
                20,
                unit="%",
                hint=L("Считайте от старой цены 50 000.", "Eski narx 50 000 dan hisoblang."),
                explanation=same(r"$\frac{50\,000-40\,000}{50\,000}\cdot100\%=20\%$."),
            ),
        ],
        "quiz": [
            number(
                L(r"Найдите $12\%$ от 500.", r"500 ning $12\%$ ini toping."),
                60,
                hint={},
                explanation=same(r"$500\cdot0{,}12=60$."),
            ),
            choice(
                L(r"Какую часть числа составляют $25\%$?", r"$25\%$ sonning qanday qismi?"),
                [("a", same(r"$\frac{1}{5}$")), ("b", same(r"$\frac{1}{4}$")), ("c", same(r"$\frac{1}{3}$")), ("d", same(r"$\frac{2}{5}$"))],
                "b",
                explanation=same(r"$25\%=\frac{25}{100}=\frac{1}{4}$."),
            ),
            number(
                L(r"$40\%$ числа равны 18. Найдите число.", r"Sonning $40\%$ i 18 ga teng. Sonni toping."),
                45,
                hint={},
                explanation=same(r"$18:0{,}4=45$."),
            ),
            number(
                L(
                    "Товар стоил 120 000 сумов, а стал стоить 150 000. На сколько процентов он подорожал?",
                    "Mahsulot 120 000 so‘m edi, 150 000 so‘m bo‘ldi. Necha foizga qimmatladi?",
                ),
                25,
                unit="%",
                hint={},
                explanation=same(r"$\frac{30\,000}{120\,000}\cdot100\%=25\%$."),
            ),
            choice(
                L(
                    r"Цену подняли на $10\%$, а потом снизили на $10\%$. Какой стала цена по сравнению с исходной?",
                    r"Narx $10\%$ ga oshirildi, keyin $10\%$ ga tushirildi. Narx boshlang‘ichiga nisbatan qanday bo‘ldi?",
                ),
                [
                    ("a", L("Не изменилась", "O‘zgarmadi")),
                    ("b", L(r"Ниже на $1\%$", r"$1\%$ ga past")),
                    ("c", L(r"Выше на $1\%$", r"$1\%$ ga yuqori")),
                    ("d", L(r"Ниже на $10\%$", r"$10\%$ ga past")),
                ],
                "b",
                explanation=L(
                    r"$1{,}1\cdot0{,}9=0{,}99$ — цена стала $99\%$ от исходной, то есть ниже на $1\%$.",
                    r"$1{,}1\cdot0{,}9=0{,}99$ — narx boshlang‘ichining $99\%$ i, ya’ni $1\%$ ga past.",
                ),
            ),
        ],
    },
    # --- Powers and roots -------------------------------------------------------
    {
        "topic": "powers-roots",
        "slug": "powers-roots-basics",
        "minutes": 20,
        "title": L("Свойства степеней и квадратный корень", "Daraja xossalari va kvadrat ildiz", "Powers and square roots"),
        "summary": L(
            r"Как умножать и делить степени, что такое $a^0$, $a^{-n}$ и $\sqrt{a}$.",
            r"Darajalarni ko‘paytirish va bo‘lish, $a^0$, $a^{-n}$ va $\sqrt{a}$ nima.",
        ),
        "blocks": [
            {
                "kind": "theory",
                "title": L("Степень и корень", "Daraja va ildiz"),
                "body": L(
                    r"$a^n$ — произведение $n$ одинаковых множителей $a$: $2^3=2\cdot2\cdot2=8$. "
                    r"По определению $a^0=1$ и $a^{-n}=\frac{1}{a^n}$ при $a\ne0$."
                    "\n\n"
                    r"**Квадратный корень** $\sqrt{a}$ из числа $a\ge0$ — неотрицательное число, квадрат которого равен $a$: "
                    r"$\sqrt{49}=7$, потому что $7^2=49$.",
                    r"$a^n$ — $n$ ta bir xil $a$ ko‘paytuvchining ko‘paytmasi: $2^3=2\cdot2\cdot2=8$. "
                    r"Ta’rifga ko‘ra $a\ne0$ bo‘lganda $a^0=1$ va $a^{-n}=\frac{1}{a^n}$."
                    "\n\n"
                    r"$a\ge0$ sonning **kvadrat ildizi** $\sqrt{a}$ — kvadrati $a$ ga teng bo‘lgan manfiy bo‘lmagan son: "
                    r"$\sqrt{49}=7$, chunki $7^2=49$.",
                ),
            },
            {"kind": "formula", "title": L("Произведение степеней", "Darajalar ko‘paytmasi"), "body": same(r"a^m\cdot a^n=a^{m+n}")},
            {"kind": "formula", "title": L("Частное степеней", "Darajalar bo‘linmasi"), "body": same(r"\frac{a^m}{a^n}=a^{m-n}")},
            {"kind": "formula", "title": L("Степень степени", "Darajaning darajasi"), "body": same(r"(a^m)^n=a^{mn}")},
            {
                "kind": "formula",
                "title": L("Корень из произведения", "Ko‘paytmaning ildizi"),
                "body": same(r"\sqrt{ab}=\sqrt{a}\cdot\sqrt{b},\quad a,b\ge0"),
            },
            {
                "kind": "example",
                "title": L(r"Пример 1. Вычислите $2^3\cdot2^4$", r"1-misol. $2^3\cdot2^4$ ni hisoblang"),
                "steps": [
                    L(r"Основания равны — показатели складываем: $2^{3+4}=2^7$.", r"Asoslar teng — ko‘rsatkichlar qo‘shiladi: $2^{3+4}=2^7$."),
                    same(r"$2^7=128$."),
                ],
            },
            {
                "kind": "example",
                "title": L(r"Пример 2. Упростите $\sqrt{50}$", r"2-misol. $\sqrt{50}$ ni soddalashtiring"),
                "steps": [
                    L(r"$50=25\cdot2$, а $25$ — точный квадрат.", r"$50=25\cdot2$, $25$ esa to‘liq kvadrat."),
                    same(r"$\sqrt{50}=\sqrt{25}\cdot\sqrt{2}=5\sqrt{2}$."),
                ],
            },
        ],
        "practice": [
            number(
                L(r"Вычислите $3^4$.", r"$3^4$ ni hisoblang."),
                81,
                hint=same(r"$3\cdot3\cdot3\cdot3$."),
                explanation=same(r"$3^4=81$."),
            ),
            number(
                L(r"Вычислите $5^{-2}$.", r"$5^{-2}$ ni hisoblang."),
                0.04,
                hint=same(r"$a^{-n}=\frac{1}{a^n}$."),
                explanation=same(r"$5^{-2}=\frac{1}{25}=0{,}04$."),
            ),
            number(
                L(r"Вычислите $\sqrt{144}$.", r"$\sqrt{144}$ ni hisoblang."),
                12,
                hint=L("Какое число в квадрате даёт 144?", "Qaysi sonning kvadrati 144?"),
                explanation=L(r"$12^2=144$, значит $\sqrt{144}=12$.", r"$12^2=144$, demak $\sqrt{144}=12$."),
            ),
        ],
        "quiz": [
            number(
                L(r"Вычислите $\frac{2^5}{2^2}$.", r"$\frac{2^5}{2^2}$ ni hisoblang."),
                8,
                hint={},
                explanation=same(r"$2^{5-2}=2^3=8$."),
            ),
            choice(
                L(r"Чему равно $(a^3)^2$?", r"$(a^3)^2$ nimaga teng?"),
                [("a", same(r"$a^5$")), ("b", same(r"$a^6$")), ("c", same(r"$a^9$")), ("d", same(r"$a^8$"))],
                "b",
                explanation=same(r"$(a^m)^n=a^{mn}$: $3\cdot2=6$."),
            ),
            number(
                L(r"Вычислите $\sqrt{0{,}81}$.", r"$\sqrt{0{,}81}$ ni hisoblang."),
                0.9,
                hint={},
                explanation=same(r"$0{,}9^2=0{,}81$."),
            ),
            number(
                L(r"Вычислите $7^0+2^{-1}$.", r"$7^0+2^{-1}$ ni hisoblang."),
                1.5,
                hint={},
                explanation=L(r"$7^0=1$, $2^{-1}=\frac{1}{2}$, сумма $1{,}5$.", r"$7^0=1$, $2^{-1}=\frac{1}{2}$, yig‘indi $1{,}5$."),
            ),
            choice(
                L(r"Упростите $\sqrt{75}$.", r"$\sqrt{75}$ ni soddalashtiring."),
                [("a", same(r"$5\sqrt{3}$")), ("b", same(r"$3\sqrt{5}$")), ("c", same(r"$25\sqrt{3}$")), ("d", same(r"$15\sqrt{5}$"))],
                "a",
                explanation=same(r"$75=25\cdot3$, $\sqrt{75}=5\sqrt{3}$."),
            ),
        ],
    },
]
