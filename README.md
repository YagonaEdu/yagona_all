# Yagona — платформа для учебных центров Узбекистана

CRM, ученики, расписание, посещаемость, оплаты, домашние задания, словари, математика — и **Yagona AI**, который снимает с учителей и администраторов рутину: проверяет тетради по фото, предупреждает об уходе учеников и пишет отчёты родителям.

National AI Hackathon · трек «Образование».

| Папка | Что это | Стек |
|---|---|---|
| `Backend-main/` | API, мультитенантность, AI (`ai/`) | Django 5.2 + DRF, Celery, PostgreSQL/SQLite |
| `frontend/` | веб: владелец, ресепшн, учитель, ученик | React 19 + Vite |
| `yagona-app/` | мобильное приложение ученика | Expo |
| `landing/` | рекламный лендинг (UZ / RU / EN, без сборки) | HTML + CSS + JS |

Подробно: [`Backend-main/README.md`](Backend-main/README.md) (раздел «Yagona AI»), [`frontend/README.md`](frontend/README.md).

## Где AI

| Функция | Экран | Проблема центра, которую решает |
|---|---|---|
| **AI-tekshiruv** — проверка тетради по фото | учитель → меню «AI-tekshiruv»; учитель → «Topshiriqlar» → «Tekshirish» → «AI bilan tekshirish» | учитель тратит часы на проверку тетрадей; AI находит ошибки и предлагает балл за ~5 с, учитель только подтверждает |
| **Карта слабых тем** | API `ai/students/{id}/weak-topics` | ошибки каждой проверки копятся по темам — видно, что подтянуть ученику |
| **Ketish xavfi** — риск ухода | владелец → главная, блок после KPI | центр теряет учеников молча; AI показывает, кто может уйти, почему и кому позвонить сегодня |
| **AI hisobot** — отчёт родителям | учитель → «O‘quvchilarim» → ученик → «AI hisobot» | родители не знают, как учится ребёнок; тёплый недельный отчёт в Telegram в один клик |
| **AI topshiriq** — ДЗ по слабым темам | учитель → «AI-tekshiruv» → вкладка «AI topshiriq» | учитель тратит время на подбор задач; AI делает задачи под ошибки группы, а код проверяет ответы AI |
| **Haftalik AI-dayjest** | владелец → главная, верхний блок | владелец не видит динамику; 3 вывода и 3 действия на неделю |
| **Yagona AI** — личный AI-репетитор | приложение и веб-кабинет ученика: центральная кнопка «Yagona AI», пункт меню с бейджем AI, плавающая кнопка и карточка на главной | ученик застрял дома с темой; AI отвечает на любой вопрос полностью и по шагам, решает и объясняет ДЗ, а на «у меня есть ДЗ» разбирает именно этого ученика: ДЗ и сроки, оценки и отзывы учителя, средний % по предметам, посещаемость, слабые темы. Чаты сохраняются, как в ChatGPT; математику пересчитывает Yagona Lab |
| **Haftalik AI-reja** | ученик → главная | ученик не знает, что повторять; план: слова по словарям, ДЗ, экзамены, слабые темы |

Приватность: фото тетради не хранится; итоговую оценку ставит учитель; в модель для риска и отчётов уходят только имя и цифры.

## Запуск

Нужно: **Python 3.12+**, **Node.js 20+**. База по умолчанию — SQLite (файл создаётся сам), PostgreSQL и Redis для локального запуска не нужны. Три части — три терминала; бэкенд всегда на `:8000`, остальные ходят к нему.

| Часть | Папка | Адрес |
|---|---|---|
| API + админка + Swagger | `Backend-main/` | http://127.0.0.1:8000/api/docs/ |
| Веб (владелец, учитель, ученик) | `frontend/` | http://localhost:5175 |
| Приложение ученика | `yagona-app/` | Expo Go (QR-код) или http://localhost:8081 |
| Рекламный лендинг | `landing/` | открыть `landing/index.html` или любой статический сервер |

```powershell
# 1. Бэкенд (первый терминал)
cd Backend-main
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements-dev.txt
copy .env.example .env          # вписать AI_API_KEY (бесплатный ключ Gemini) или оставить пустым — демо-режим
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py seed_full_demo   # демо-центры, сотрудники, ученики
.\venv\Scripts\python.exe manage.py seed_ai_demo --slug inha --teacher teacher1@inha.example.com
.\venv\Scripts\python.exe manage.py runserver 0.0.0.0:8000
```

```powershell
# 2. Веб (второй терминал)
cd frontend
copy .env.example .env
npm install
npm run dev                     # http://localhost:5175 — /api проксируется на :8000
```

```powershell
# 3. Приложение ученика (третий терминал)
cd yagona-app
npm install
npx expo start                  # QR-код → Expo Go на телефоне (та же Wi-Fi сеть)
npx expo start --web            # или в браузере: http://localhost:8081
```

Телефон сам находит бэкенд по адресу компьютера в сети (`<IP компьютера>:8000`), поэтому бэкенд запускается на `0.0.0.0:8000`. Другой адрес — `EXPO_PUBLIC_API_URL` в `yagona-app/.env` (см. `.env.example`). Кнопка «Kirmasdan demoni ko‘rish» в приложении работает вообще без бэкенда.

Без `AI_API_KEY` всё работает в **демо-режиме**: подготовленные ответы с бейджем «Demo», без интернета. С ключом и `AI_FALLBACK_TO_DEMO=true` при исчерпании бесплатной квоты AI отвечает шаблоном, а не ошибкой.

Лендинг (`landing/`) — отдельный статический сайт без сборки и без бэкенда: просто откройте `landing/index.html` в браузере или выложите папку на любой хостинг (например, `yagona.app`). Для проверки локально: `npx serve landing` → http://localhost:3000.

Файлы `.env` с ключами в git не попадают (`.gitignore`), в репозитории только `.env.example`.

## Как проверить (5 минут)

Пароль сотрудников — `StrongPass123`; на странице входа в режиме разработки есть кнопки «владелец / учитель / ученик».

1. **Проверка тетради.** Войти как учитель `teacher1@inha.example.com` → меню **AI-tekshiruv** → загрузить или снять фото решения → (по желанию) задание, правильный ответ, ученик → **AI bilan tekshirish**. Справа: «Taklif: 3 / 5», ошибки «где / ошибка / как правильно», сильные стороны, следующий шаг → поставить итог → **Tasdiqlash**. Внизу — история.
2. **AI в проверке ДЗ.** Учитель → **Topshiriqlar** → задание с работой на проверку → **Tekshirish** → **AI bilan tekshirish**: балл и комментарий подставятся, остаётся сохранить.
3. **Риск ухода.** Войти как владелец `owner@inha.example.com` → **главная** → блок **Ketish xavfi**: Jasur Toshmatov и Malika Yusupova — высокий риск, причины, совет AI, кнопка «Qo‘ng‘iroq qilish». «Qayta hisoblash» — пересчитать.
4. **Отчёт родителям.** Учитель → **O‘quvchilarim** → открыть ученика → **AI hisobot** → поправить текст → **Telegramga yuborish** (без `TELEGRAM_BOT_TOKEN` сообщение встаёт в очередь).
5. **AI-задание.** Учитель → **AI-tekshiruv** → вкладка **AI topshiriq** → группа **Math A** (слабые темы подставятся сами) → **AI bilan topshiriq yaratish** → у задач видно «Javob tekshirildi» или «AI xato qildi — javob tuzatildi» → **Uy vazifasi qoralamasi sifatida saqlash**.
6. **Дайджест владельца.** Владелец → главная → **Haftalik AI-dayjest**.
7. **План ученика.** Войти как ученик `+998711000005` / `+998711000005Inha Academy` → главная → **Haftalik AI-reja** (для словарей: `manage.py seed_learning_demo --student +998711000005`).
8. Язык интерфейса (UZ / RU / EN) — переключатель вверху; AI отвечает на выбранном языке.

## Скриншоты

> Заглушки — заменить реальными снимками перед сдачей.

| | |
|---|---|
| `docs/screenshots/ai-check.png` — AI-tekshiruv: фото и результат | `docs/screenshots/churn-risk.png` — Ketish xavfi на главной |
| `docs/screenshots/homework-ai.png` — AI в проверке ДЗ | `docs/screenshots/parent-report.png` — AI hisobot |

## Тесты

```powershell
cd Backend-main
$env:TEST_USE_SQLITE='true'; .\venv\Scripts\pytest.exe     # 328 тестов
.\venv\Scripts\ruff.exe check .
cd ..\frontend; npm run build
```
