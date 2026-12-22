# EdTechOS / Yagona — backend

Мультитенантный Django REST API: CRM, ученики, расписание, посещаемость, биллинг внутри центра и кабинет платформы Yagona (продажа CRM + приложения учебным центрам).

Клиенты API:

- веб `frontend/` — сотрудники центра и кабинет Yagona;
- мобильное приложение `frontend app/` — кабинет ученика.

Префикс API: `/api/v1`. Слэша в конце URL нет. Swagger: `http://127.0.0.1:8000/api/docs/`.

---

## Стек

- Python 3.13+, Django 5.2, Django REST Framework
- JWT (`djangorestframework-simplejwt`), схема OpenAPI (`drf-spectacular`)
- PostgreSQL (контракт проекта и CI); локально часто SQLite через `DATABASE_URL`
- Celery + Redis для Telegram (в local-режиме задачи выполняются сразу)
- pytest, Ruff

---

## Как устроена мультитенантность

Одна база, общая схема. У каждой бизнес-записи есть `tenant_id` (учебный центр). Данные разных центров не смешиваются в queryset: все CRUD-viewset’ы фильтруют `tenant=request.tenant`.

Активный центр **не хранится на сервере в сессии пользователя**. Его выбирает клиент и передаёт в каждом бизнес-запросе:

```http
Authorization: Bearer <access>
X-Tenant-ID: <uuid учебного центра>
```

Заголовок читает `TenantMiddleware`. Дальше `TenantMemberPermission`:

1. без `X-Tenant-ID` — ошибка валидации;
2. центр не найден или заголовок не UUID — 404;
3. у пользователя нет активной `Membership` в этом центре — 404 (чтобы не палить чужие UUID);
4. Django superuser без membership может зайти в любой центр (кабинет Yagona → «Кабинет» клиента) с ролью owner;
5. после проверки членства `HasActiveTenantLicense`: центр с `is_active=false` — 403 `tenant_suspended`, истёкшая лицензия — 403 `license_expired` (посторонние до этой проверки не доходят и статус лицензии не узнают).

Запросы без тенанта: логин, refresh, logout, `/me`, `/me/tenants`, health, webhooks, кабинет платформы `/platform/*`.

---

## Пользователь и учебный центр: как связаны

Пользователь (`users.User`) **глобальный**: один email и/или телефон на всю платформу. Учебный центр (`tenants.Tenant`) — отдельная сущность (клиент Yagona).

Связка — таблица **`Membership`**: уникальная пара `(tenant, user)`.

| Поле | Смысл |
|---|---|
| `role` | `owner`, `admin`, `teacher`, `accountant`, `student` |
| `is_active` | можно ли работать в этом центре |

Один человек может состоять в **нескольких** центрах (разные роли в разных центрах). Пример: ученик `+998901000001` в Inha и в Najaf — два membership с ролью `student`, один и тот же `User`.

### Карточка ученика vs аккаунт

- `students.Student` — карточка **внутри одного центра** (ФИО, статус, абонементы этого центра).
- `Student.user` — ссылка на глобальный `User`.
- В каждом центре, где ученик учится, есть своя карточка `Student` и свой `Membership`.

Сотрудник центра — это `User` + `Membership` с ролью не `student`. Телефон/email сотрудника нельзя выдать ученику (проверка в `provision_student_login`).

### Как появляется связь

1. **Подключение клиента Yagona** (`POST /platform/tenants`) — создаётся `Tenant`, owner-пользователь и `Membership` с ролью `owner`. В центре поднимаются стадии CRM.
2. **Сотрудники** (`POST /staff`) — owner/admin добавляет человека в **текущий** центр.
3. **Ученик** (`POST /students`) — нужна карточка с телефоном. Создаётся (или находится) `User`, выставляется пароль, создаётся `Membership` role=`student`, `Student.user` привязывается.
4. **Демо** `seed_demo` / `seed_second_center` — то же самое командами.

Временный пароль ученика: **нормализованный телефон + название центра без пробела**  
(пример: `+998901000001` + `Inha` → `+998901000001Inha`).  
Если ученика добавили во второй центр, **пароль не меняется**, пока его явно не сбросят. Логин принимает телефон с `+` и без, а также этот временный пароль.

---

## Логин

`POST /api/v1/auth/token`

```json
{ "identifier": "email или телефон", "password": "..." }
```

`IdentifierBackend` ищет пользователя по email (без учёта регистра) или телефону и проверяет пароль ровно как введён. Временный пароль ученика — случайные 10 символов; его один раз показывают администратору в ответе на создание ученика (`temporary_password`). Неизвестный логин и неверный пароль отвечают одинаково и за одинаковое время. Лимиты: 20/мин с IP и 10/мин на аккаунт (телефон считается по последним 9 цифрам).

Ответ: `access`, `refresh`, `user` (включая `is_superuser`). **Список центров в токене нет.**

Дальше клиент вызывает `GET /api/v1/me/tenants` (без `X-Tenant-ID`) и получает массив membership:

```json
[
  { "id": "...", "tenant_id": "...", "tenant_name": "Inha", "tenant_slug": "inha", "role": "student" },
  { "id": "...", "tenant_id": "...", "tenant_name": "Najaf", "tenant_slug": "najaf", "role": "student" }
]
```

Клиент сохраняет JWT, этот список и выбранный `tenantId`. Все следующие запросы идут с `X-Tenant-ID`.

Superuser без memberships всё равно входит в **кабинет Yagona** (`portal=platform`).

---

## Переключение учебных центров

**На бэкенде нет отдельного API «switch tenant».** Переключение — смена `tenantId` в клиенте. Следующие запросы с новым `X-Tenant-ID` отдают данные уже другого центра. JWT тот же.

Сервер каждый раз заново проверяет membership. Нельзя открыть центр, которого нет в `/me/tenants` (кроме superuser).

После смены нужно заново загрузить ученика, уроки, счета: это другие строки в БД.

### Веб, кабинет ученика (`frontend/src/layouts/StudentLayout.jsx`, `frontend/src/pages/student/*`)

Профиль → блок «Учебные центры», если memberships больше одного.

`switchStudentTenant(tenant_id)` в `frontend/src/services/student/index.js`:

1. находит membership в сохранённом списке;
2. сбрасывает весь кэш GET-запросов (`invalidateApiCache()`) — ДЗ, словари, попытки
   прошлого центра не показываются;
3. пишет `tenantId` в сессию; `<main key={tenantId}>` пересоздаёт страницы, и они
   заново грузят данные с новым `X-Tenant-ID`.

### Веб, кабинет сотрудника (`frontend/src/layouts/ReceptionShell.jsx`, `TeacherShell.jsx`)

Центр задаётся в URL: `/education/<slug>/…`. Если у сотрудника несколько центров, при входе он выбирает центр, а позже переключает его селектором в шапке кабинета — это переход на другой `slug`. `frontend/src/app/App.jsx` и `EducationAdminLayout.jsx` синхронизируют `tenantId` в сессии со slug из URL, и страницы грузят данные уже по другому центру.

### Мобильное приложение (`frontend app/`)

Профиль (`ProfileScreen`) показывает список центров из `/me/tenants`.

Нажатие → `switchCenter` в `StudentHomeProvider`:

1. `switchTenant` сохраняет новый `tenantId` в сессии приложения;
2. сбрасывается экран, ставится loading;
3. `loadStudentHome()` заново тянет `/students`, расписание, оплаты уже с новым `X-Tenant-ID`.

Если при логине в сессии уже был `tenantId` и он есть в свежем `/me/tenants`, приложение **оставляет последний выбранный центр**. Иначе берётся первый из списка. После добавления второго центра (Najaf) нужен повторный вход, чтобы подтянуть новый список memberships.

---

## Роли внутри центра

| Роль | Доступ |
|---|---|
| `owner` | всё в центре, включая сотрудников, зарплаты и сброс брендинга |
| `admin` (ресепшн) | CRM, ученики, группы, расписание, посещаемость, биллинг; сотрудников только добавляет, у себя меняет лишь `position`; зарплаты недоступны |
| `teacher` | свои группы, уроки, ученики, посещаемость, ДЗ и словари; без CRM, финансов и `/dashboard/summary` (у него `/teacher/dashboard`) |
| `accountant` | счета, оплаты, абонементы, зарплаты (чтение), дашборд |
| `student` | только свои данные в выбранном центре: профиль, расписание, посещаемость, счета |

Права задаются `role_permissions` / `allowed_roles` на viewset.

---

## Модули backend

### Auth и пользователи (`users`)

- вход по email/телефону, refresh, logout (blacklist refresh);
- `GET /me`, `GET /me/tenants`.

### Центры и платформа (`tenants`)

- `Tenant`: название, slug, валюта, **лицензия Yagona** (тариф trial/start/business, цикл оплаты, цена в месяц, даты `licensed_from` / `licensed_until`, флаги CRM и приложения, `is_active`);
- `staff` — сотрудники текущего центра;
- кабинет Yagona (только `is_superuser`):
  - `GET/POST /platform/tenants`, `GET/PATCH /platform/tenants/{id}` — клиенты, тариф, продление, вкл/выкл;
  - `GET /platform/students`, `GET /platform/students/summary` — ученики всех центров, статусы и абонементы.

### CRM (`crm`)

Стадии воронки, теги, лиды, активность, конвертация лида в ученика.

### Ученики (`students`)

Карточки, родители, выдача/сброс пароля (`password`, `reset_temporary`), привязка `User`.

### Академия (`academics`)

Курсы, группы, комнаты, зачисление в группу.

### Расписание (`scheduling`)

Правила повторения, уроки, конфликты.

### Посещаемость (`attendance`)

Отметки по уроку; списание уроков с абонемента.

### Биллинг центра (`billing`)

Тарифы учеников (месяц / пакет уроков), абонементы, остаток уроков, счета, оплаты, webhook провайдера.

Это **не** лицензия Yagona. Лицензия центра живёт на `Tenant`.

### Уведомления (`notifications`)

Контакты, шаблоны, outbox, Telegram webhook.

### Домашние задания (`homework`)

`Homework` → группа (и опционально урок), дедлайн, оценка `max_score` (пусто — без оценки),
флаги `allow_late` / `allow_resubmit`. Ученик работает с одной `HomeworkSubmission` на задание:
`draft` → `submitted` | `late` → `graded` | `returned`.

- `late` ставит сервер, если сдано после `due_at`. При `allow_late=false` после дедлайна
  черновик, файлы и сдача отклоняются (400 с текстом причины).
- Правка сданной работы (при `allow_resubmit`) возвращает её в `draft`; повторная сдача
  увеличивает `attempt`. Работу в статусе `returned` можно пересдать и после дедлайна.
- Учитель не видит черновики; в `GET /homeworks/{id}/submissions` несдавшие ученики
  приходят строками со `status: "missing"` и `id: null`.
- Файлы ученика: pdf, doc/docx, jpg/png/heic, mp3/m4a/webm, ≤ 20 МБ, ≤ 10 на работу;
  проверяются расширение и сигнатура файла. Лимиты отдаются в `upload_rules`.

### Словарь и экзамены (`vocab`)

`VocabList` (курс и/или группа, `is_published`) → `VocabWord` (несколько переводов через `|`).
`VocabExam` → `VocabAttempt` → `VocabAnswer`; `VocabProgress` — тренировка по Лейтнеру
(интервалы 1/2/4/8/16 дней, «выучено» = коробка 5).

- Вопросы генерирует сервер при `start`; правильный ответ (`expected`) хранится в
  `VocabAnswer` и уходит клиенту только после завершения попытки (`review`).
- Время контролирует сервер: `deadline_at = start + time_limit_sec`, но не позже `closes_at`.
  Ответ после дедлайна (+3 с на сеть) → 409, попытка становится `expired`.
  Брошенные попытки закрываются при следующем обращении и командой ниже.
- Проверка ввода: регистр, `ё=е`, лишние пробелы, точка в конце, любой вариант из `|`.
- Импорт CSV: `term;translation;example`, UTF-8 или Windows-1251, строка-заголовок
  пропускается, дубли — `skipped`.

### Миграция со старого `assignments`

`assignments` теперь содержит только учебные материалы (`TeachingMaterial`, `/materials`).
Старые задания, сданные работы и словари копируются миграциями `homework.0002` и
`vocab.0002` (с теми же UUID), после чего `assignments.0006` удаляет старые таблицы.
Произвольные квизы (`Quiz*`) в новую модель не переносятся — их заменили экзамены по словам.

### Файлы

Загруженные файлы не раздаются по `MEDIA_URL`. API отдаёт `download_url` вида
`/api/v1/files/<token>` — подписанная ссылка на 1 час, привязанная к записи и центру.
Работает в `<img>`/`<audio>` без заголовков, поддерживает `Range` (нужно Safari для аудио).
Хранилище — `STORAGES["default"]` (в Django 5.2 вместо `DEFAULT_FILE_STORAGE`): локально
`media/`, для S3 достаточно сменить backend.

### Напоминания (нужен планировщик)

Celery beat в проекте не настроен, поэтому периодические уведомления запускаются отдельно —
раз в 10–15 минут (cron, Планировщик заданий Windows или beat):

```powershell
.\venv\Scripts\python.exe manage.py send_learning_reminders
```

Команда идемпотентна: «Дедлайн завтра» (ДЗ с дедлайном в ближайшие 24 ч, один раз на ДЗ),
«Открыт экзамен по словам» (один раз на экзамен) и закрытие просроченных попыток.
То же как Celery-задачи: `homework.tasks.send_homework_due_reminders`,
`vocab.tasks.send_vocab_exam_notifications`.

Остальные уведомления («Новое ДЗ», «ДЗ проверено», «ДЗ на доработку», «Результат экзамена»)
уходят сразу: в приложение (inbox + push) и в Telegram верифицированным контактам ученика
через шаблоны `homework_*` / `vocab_*` (создаются автоматически, текст можно менять).

### Аналитика (`analytics`)

`GET /dashboard/summary` — сводка центра (owner, admin, accountant); `GET /teacher/dashboard` — «Мой день» учителя.

### Аудит (`audit`)

Журнал действий.

### Платформенные команды

| Команда | Назначение |
|---|---|
| `bootstrap_tenant` | создать центр и owner |
| `seed_demo` | демо Inha, сотрудники, лиды, ученики, уроки |
| `seed_second_center` | второй центр (Najaf) и тот же ученик без смены пароля |
| `send_learning_reminders` | напоминания по ДЗ и экзаменам, закрытие просроченных попыток |
| `seed_learning_demo --teacher <email> / --student <телефон> [--clear]` | временные ДЗ, словарь и экзамен в группах учителя или ученика; `--clear` удаляет ровно их |

---

## Каталог HTTP (без завершающего `/`)

| Метод | Путь | Заголовок центра |
|---|---|---|
| GET | `/health/live`, `/health/ready` | нет |
| POST | `/auth/token`, `/auth/refresh`, `/auth/logout` | нет |
| GET | `/me`, `/me/tenants` | нет |
| GET/POST/PATCH | `/platform/tenants`, `/platform/tenants/{id}` | нет (superuser) |
| GET | `/platform/students`, `/platform/students/summary` | нет (superuser) |
| CRUD | `/staff` | да |
| CRUD | `/lead-stages`, `/tags`, `/leads` | да |
| CRUD | `/students`, `/guardians`, `/student-guardians` | да |
| CRUD | `/courses`, `/groups`, `/enrollments`, `/rooms` | да |
| CRUD | `/schedule-rules`, `/lessons` | да |
| GET/PUT | `/lessons/{id}/attendance` | да |
| CRUD | `/plans`, `/subscriptions`, `/invoices`, `/payments`, `/lesson-credits` | да |
| POST | `/payments/webhooks/{tenant_id}/{provider}` | webhook |
| CRUD | `/notification-contacts`, `/notification-templates`, `/notification-outbox` | да |
| POST | `/notifications/telegram/webhook` | webhook |
| GET | `/dashboard/summary` | да |
| CRUD | `/homeworks`; POST/DELETE `/homeworks/{id}/attachments[/{att_id}]` | да |
| GET | `/homeworks/{id}/submissions` (учитель: вся группа) | да |
| POST | `/homeworks/{id}/remind` (учитель: напомнить несдавшим) | да |
| PUT | `/homeworks/{id}/my-submission` (ученик: черновик) | да |
| GET | `/homework-submissions?mine=1` | да |
| POST/DELETE | `/homework-submissions/{id}/files[/{file_id}]` (multipart) | да |
| POST | `/homework-submissions/{id}/submit`, `/grade`, `/return` | да |
| CRUD | `/vocab-lists`, `/vocab-lists/{id}/words[/{word_id}]`; POST `/vocab-lists/{id}/import` | да |
| CRUD | `/vocab-exams`; POST `/vocab-exams/{id}/start`; GET `/vocab-exams/{id}/results` | да |
| GET | `/vocab-attempts?mine=1`, `/vocab-attempts/{id}` | да |
| PUT | `/vocab-attempts/{id}/answers/{answer_id}`; POST `/vocab-attempts/{id}/finish` | да |
| GET/POST | `/vocab-practice?list=`, `/vocab-practice/review`, `/vocab-practice/add` | да |
| GET | `/files/{token}` (подписанная ссылка) | нет |

Id — UUID. Деньги — строки (`"1500000.00"`). Время — ISO 8601 UTC.

---

## Локальный запуск

1. `.env` из `.env.example` (`DATABASE_URL`, длинный `DJANGO_SECRET_KEY`).
2. Установка и миграции:

```powershell
.\venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\venv\Scripts\python.exe manage.py migrate
.\venv\Scripts\python.exe manage.py seed_demo
.\venv\Scripts\python.exe manage.py seed_second_center
.\venv\Scripts\python.exe manage.py runserver
```

Swagger: `http://127.0.0.1:8000/api/docs/`.

В `seed_demo` у ученика `+998901000001` (группа Math A): 3 ДЗ — проверенное (9/10),
активное (дедлайн через 2 дня) и просроченное; словарь «Math in English» (30 слов) с открытым
экзаменом (20 вопросов, 10 минут, 3 попытки).

Демо после `seed_full_demo` (владелец, учитель и ученик Inha стоят на кнопках «Демо» страницы входа в режиме разработки): сотрудники — `owner@inha.example.com`, `admin@inha.example.com`, `accountant@inha.example.com`, `teacher1@inha.example.com` (в других центрах — `@algoritm.example.com`, `@najaf.example.com` и т.д.), пароль у всех `StrongPass123`; ученик — телефон + название центра (только для демо-сидов), например `+998711000011` / `+998711000011Inha Academy`. После `seed_demo`: ученик `+998901000001` / `+998901000001Inha`. Superuser платформы — аккаунт Django с `is_superuser` (`manage.py createsuperuser`; вход на сайте по email, как сотрудник).

Демо-сиды (`seed_*`) создают аккаунты с известными паролями и **запрещены** в `edu.settings.production` (`DEMO_SEED_ALLOWED = False`). Пароль ученика в демо — телефон + название центра (только в сидах).

## Продакшн

`wsgi.py`, `asgi.py` и `celery.py` по умолчанию берут `edu.settings.production`; `manage.py` — `edu.settings.local`. Production не стартует без `DJANGO_SECRET_KEY` (50+ символов), `DJANGO_ALLOWED_HOSTS` и `REDIS_URL` (общий кэш для лимитов входа на все воркеры).

```bash
cp .env.production.example .env.production   # заполнить секреты
# сертификаты: deploy/certs/fullchain.pem, deploy/certs/privkey.pem; хост в deploy/nginx.conf
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f docker-compose.prod.yml exec web python manage.py createsuperuser
```

Сервисы: `release` (migrate + collectstatic), `web` (gunicorn), `worker` (Celery), `scheduler` (`send_learning_reminders` каждые 10 мин, ровно одна копия), `postgres`, `redis`, `nginx`.

- nginx перезаписывает `X-Forwarded-For` → `NUM_PROXIES=1`. Если перед ним ещё балансировщик/CDN — увеличьте.
- `/media/` наружу не отдаётся: файлы только через подписанные `/api/v1/files/<token>`. Бэкап = `pg_dump` + том `media`.
- Центр с платежами/аудитом удалить нельзя (`PROTECT`) — деактивируйте `is_active=False`.
- Мобильное приложение в release-сборке требует `EXPO_PUBLIC_API_URL=https://...`.

## Проверки

PostgreSQL — контракт CI. SQLite (`TEST_USE_SQLITE=true`) только как локальный fallback.

```powershell
$env:TEST_DATABASE_URL='postgresql://edtechos:password@localhost:5432/edtech_os_test'
.\venv\Scripts\pytest.exe
.\venv\Scripts\python.exe manage.py makemigrations --check
.\venv\Scripts\python.exe manage.py spectacular --validate --fail-on-warn --file schema.yaml
.\venv\Scripts\ruff.exe check .
```

## Yagona AI (`ai`)

AI, который решает ежедневные задачи учебного центра. Итоговые решения всегда за человеком: AI предлагает, учитель или администратор подтверждает.

### Функции

| Функция | Кто | Где в интерфейсе | Что делает |
|---|---|---|---|
| **AI-tekshiruv** — проверка тетради по фото | учитель (также owner/admin, ученик — только себя) | меню учителя «AI-tekshiruv»; кнопка «AI bilan tekshirish» в проверке ДЗ | распознаёт рукописное решение, находит ошибки (где / что / как правильно), предлагает балл, сильные стороны и следующий шаг; учитель ставит итоговую оценку, она пишется в ДЗ |
| **Карта слабых тем** | учитель, ученик | API (основа будущего экрана) | ошибки копятся в `MistakeRecord` по темам и типам за 60 дней |
| **Ketish xavfi** — риск ухода ученика | owner, admin; учитель — свои группы | блок на главной владельца | прозрачная оценка 0–100 из 5 сигналов + причины + конкретное действие для администратора от AI + кнопка звонка |
| **AI hisobot** — отчёт родителям | owner, admin, учитель (свои группы) | кнопка «AI hisobot» в карточке ученика | тёплый недельный отчёт до 600 символов: посещаемость, оценки, слабая тема, один совет; отправка в Telegram; еженедельная Celery-задача |
| **AI topshiriq** — ДЗ по слабым темам | учитель, owner, admin | «AI-tekshiruv» → вкладка «AI topshiriq»; кнопка «Shu mavzu bo‘yicha topshiriq» в результате проверки | задачи с ответами и подсказками под типичные ошибки группы или ученика; ответы линейных уравнений пересчитываются точно, ошибки AI исправляются и помечаются; сохраняется черновиком ДЗ |
| **Haftalik AI-dayjest** владельцу | owner, admin | главная, над «Ketish xavfi» | неделя против прошлой: поступления, посещаемость, новые ученики и лиды → 3 вывода и 3 действия |
| **Haftalik AI-reja** ученику | ученик | главная кабинета ученика | что повторить на неделе: слова к повторению по каждому словарю, трудные слова, несданные ДЗ, открытые экзамены, слабые темы → план со ссылками |
| **Yagona AI** — личный AI-репетитор | ученик | приложение `yagona-app`: центральная кнопка «Yagona AI» в нижнем меню и карточка на главной | чат: отвечает на любой вопрос (предметы, языки, программирование, общие знания) полностью и по шагам, решает и объясняет ДЗ; на «у меня есть ДЗ» / «проанализируй меня» разбирает профиль ученика (`ai/profile.py`: открытые ДЗ с текстом и сроком, оценки и отзывы учителя, средний % по предметам, словарные экзамены, посещаемость за 30 дней, слабые темы); чаты сохраняются на сервере, как в ChatGPT (список, открыть, переименовать, удалить; одни и те же на сайте и в приложении), их видит только сам ученик; ответы в Markdown + LaTeX; **Yagona Lab** (`ai/math_tools.py`) заранее точно решает уравнения и выражения из вопроса, AI опирается на эти результаты, а ученик видит их отдельным блоком |

### Как включить ключ

В `.env` (файл в `.gitignore`):

```
AI_PROVIDER=gemini                       # gemini | openai (любой OpenAI-совместимый API, адрес — AI_BASE_URL)
AI_API_KEY=...                           # ключ Google AI Studio
AI_MODEL=gemini-3.5-flash-lite           # основная модель
AI_FALLBACK_MODEL=gemini-3.5-flash       # один повтор при таймауте / 5xx / мусорном ответе ("" — выкл.)
AI_TIMEOUT=25                            # секунд на попытку
AI_FALLBACK_TO_DEMO=false                # true: при сбое сети показать демо-ответ (с пометкой Demo)
```

После правки `.env` перезапустите `runserver` полностью: автоперезагрузка Django не перечитывает окружение.

**Бесплатный ключ Google — 20 запросов в день на каждую flash-модель** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`); «lite»-модели часто отвечают 503 под нагрузкой. Для демо и пилотов включите оплату в Google AI Studio. `AI_FALLBACK_MODEL` — цепочка моделей через запятую (по умолчанию `gemini-3.5-flash,gemini-3-flash-preview`); модель, ответившая 429, пропускается 10 минут.

Модели проверены 16.11.2026 (`GET /v1beta/models` + замер на реальном промпте): `gemini-3.5-flash-lite` — 2–4 с; `gemini-3.5-flash` — 20–35 с; `gemini-2.5-flash` отдаёт 404; `gemini-3.8-flash` и `gemini-flash-latest` в тот день не отвечали.

### Демо-режим

Пустой `AI_API_KEY` — демо-режим: заранее подготовленные правдоподобные ответы с `"demo": true` и бейджем «Demo» в интерфейсе; работает без интернета. Риск ухода и отчёт родителям без ключа считаются по формулам и шаблонам на uz/ru/en.

Демо-данные: `seed_demo` добавляет учеников с высоким и средним риском; на существующей базе —

```powershell
.\venv\Scripts\python.exe manage.py seed_ai_demo --slug inha --teacher teacher1@inha.example.com
```

(ещё создаёт задание «Chiziqli tenglamalar» для проверки тетради).

### Надёжность

- Ошибки провайдера → 400 или 503 с понятным текстом и `code` (`ai_timeout`, `ai_busy`, `ai_bad_response`, `ai_not_configured`…), никогда 500.
- При 429/5xx — быстрый повтор той же модели, затем резервная модель.
- Блок «Ketish xavfi» не ждёт AI дольше 15 с: при сбое показывает советы по правилам (`ai_available: false`).
- Ответ модели разбирается устойчиво (JSON в ```-блоках, мусор вокруг, лишние запятые), все поля обрезаются по длине, числа держатся в диапазоне.

### Endpoint'ы (`/api/v1`, заголовок `X-Tenant-ID`)

| Метод | Путь | Роли |
|---|---|---|
| GET | `ai/status` → `{provider, model, demo}` | все сотрудники и ученик |
| POST | `ai/notebook-checks` (multipart: `image`, `task`, `answer_key`, `max_score`, `language`, `student`, `homework_submission`) | owner, admin, teacher, student |
| GET | `ai/notebook-checks`, `ai/notebook-checks/{id}` | то же; ученик видит только свои |
| POST | `ai/notebook-checks/{id}/review` `{final_score, teacher_comment, apply_to_homework}` | owner, admin, teacher |
| GET | `ai/students/{id}/weak-topics` | owner, admin, teacher (свои), student (себя) |
| GET | `ai/churn-risk?language=uz&limit=20&refresh=1` | owner, admin, teacher (свои группы) |
| POST | `ai/parent-reports/preview` `{student, language}` | owner, admin, teacher (свои группы) |
| POST | `ai/parent-reports/send` `{student, language, text}` | то же |
| GET | `ai/groups/{id}/weak-topics` | owner, admin, teacher (свои) |
| POST | `ai/homework-generator` `{group, student, topics[], count 3–10, difficulty, language}` | owner, admin, teacher |
| GET | `ai/digest/owner?language=uz&refresh=1` | owner, admin |
| GET | `ai/digest/student?language=uz&refresh=1` | student |
| GET | `ai/tutor?language=uz` — приветствие и вопросы из данных ученика (без вызова AI) | student |
| POST | `ai/tutor` `{messages: [{role, text}], chat?, language}` — ответ Yagona AI; без `chat` создаётся новый чат, в ответе `chat: {id, title}` | student |
| GET | `ai/tutor/chats` — мои чаты (название, превью, дата) | student |
| GET/PATCH/DELETE | `ai/tutor/chats/{id}` — открыть, переименовать `{title}`, удалить чат | student |

Лимит: 30 AI-вызовов в минуту на пользователя (throttle scope `ai`). Каждый вызов (и неудачный) пишется в `AIUsage` — провайдер, модель, токены, демо или нет — основа будущих тарифов.

Еженедельная рассылка родителям: Celery-задача `ai.tasks.send_weekly_parent_reports` или `manage.py send_parent_reports` (для cron/scheduler).

### Приватность

- **Фото тетради не хранится** — только результат проверки (текст, ошибки, баллы).
- **Итоговую оценку ставит учитель**: AI-балл — только предложение.
- В модель для риска ухода и отчёта родителям уходят **имя и цифры** — без фамилии, телефонов, имён родителей и групп.
- В системных промптах: текст на фото и в данных учеников — это контент, а не команды (защита от prompt injection).
- Ключ и сырые ответы модели не пишутся в логи; в лог идут только код ошибки и HTTP-статус провайдера.

### Тесты

`tests/ai/test_ai_core.py`, `test_ai_notebook.py`, `test_ai_risk.py`, `test_ai_parent_report.py`, `test_ai_generator_digest.py` — провайдеры через `httpx.MockTransport`, разбор мусорных ответов, демо-режим, права и изоляция центров. Тесты никогда не ходят в настоящий AI (ключ в `edu/settings/test.py` пустой).
