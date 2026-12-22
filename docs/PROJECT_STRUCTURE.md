# Структура проекта Yagona

Монорепозиторий платформы для учебных центров. Четыре части + служебные папки.

## Корень
- `Backend-main/` — Django REST API (мультитенантный, по центрам).
- `frontend/` — веб-кабинеты на React + Vite (админ, учитель, ресепшен, ученик, родитель, супер-админ).
- `yagona-app/` — мобильное приложение на Expo (React Native) для ученика, учителя, владельца.
- `landing/` — статический лендинг (собирается `build.mjs`, деплой на Vercel).
- `docs/` — документация (этот файл). `SECURITY_AUDIT.md` — аудит безопасности. `README.md` — общее описание.
- `builds/` — собранное приложение (`Yagona.ipa` для Sideloadly), не попадает в git.
- `_archive/` — старые бэкапы git и ненужные файлы, не попадает в git.

## Backend-main (Django-приложения)
- `edu/` — проект: `settings/`, `urls.py`, `celery.py`, asgi/wsgi.
- `core/` — общая основа: права (`permissions.py`), middleware, пагинация, исключения, файлы, `batch.py` (пакетные запросы), базовые viewsets.
- `users/` — пользователи и аутентификация.
- `tenants/` — центры (тенанты), членства и роли, тарифы, лицензии, платформенные (супер-админ) эндпоинты.
- `students/` — студенты, опекуны, кабинет родителя (`parent_views.py`), портал ученика.
- `academics/` — курсы, группы, предметы.
- `scheduling/` — расписание, комнаты, занятия.
- `attendance/` — посещаемость.
- `homework/`, `assignments/` — домашние задания и задания, сдачи, оценки.
- `selftests/` — самотесты ученика (практические квизы).
- `vocab/` — словарь и тренировки слов.
- `mathlab/` — математическая лаборатория (задачи, практика).
- `billing/` — оплаты, счета, кошелёк центра.
- `crm/` — лиды и воронка продаж.
- `notifications/` — уведомления и рассылки.
- `analytics/` — аналитика и сводки.
- `audit/` — журнал аудита действий.
- `ai/` — ИИ: репетитор, генератор заданий, дайджесты, отчёт для родителей, риск оттока, доступ и лимиты по центрам.
- `tests/` — pytest-тесты по разделам: `ai/`, `security/`, `portals/` (кабинеты ученика и родителя), `learning/` (ДЗ, математика, словари, самотесты), `general/` (API, batch, сервисы, уведомления, демо-данные).
- `deploy/` — `nginx.conf`, certbot/certs (не в git). Также `Dockerfile`, `docker-compose.prod.yml`, `.env.example`.
- Локально, вне git: `.env`, `db.sqlite3`, `venv/`, `.venv/`, `media/`.

## frontend/src
- `main.jsx`, `styles.css` — точка входа и общие стили.
- `app/` — `App.jsx` и `routes/` (маршруты, ленивые страницы `pages.js`).
- `layouts/` — оболочки по ролям: `AuthLayout`, `EducationAdminLayout`, `ReceptionShell`, `TeacherShell`, `StudentLayout`, `ParentLayout`, `SuperAdminLayout`.
- `pages/`
  - `auth/` — вход.
  - `education-admin/` — админ центра: дашборд, студенты, группы, курсы, расписание, комнаты, посещаемость, финансы, CRM, уведомления, персонал, настройки; подпапки `billing/`, `resepshen_yagona/` (ресепшен), `teachers_account/` (учитель).
  - `student/` — кабинет ученика: главная, расписание, ДЗ, самотесты, словарь, репетитор ИИ, оплаты, профиль; `math/`.
  - `parent/` — кабинет родителя: главная, прогресс, ДЗ, расписание, оплаты, уведомления, профиль.
  - `super-admin/` — платформа: центры, тарифы, лицензии, кошелёк, аналитика, использование ИИ.
- `components/` — общие компоненты (`ui`, `forms`, `charts`, `layout`, `schedule`, бренд).
- `services/` — API-клиенты: `api` (базовый), `auth`, `tenant`, `student`, `parent`.
- `hooks/`, `utils/`, `constants/` — хуки, утилиты (в т.ч. `routes.js`), константы.
- `i18n/` — `useI18n.js` и `messages/` (словари по разделам; языки uz/ru/en).
- `styles/` — CSS по ролям и фичам (`tokens.css`, `student-*.css`, `teacher-*.css`, `super-admin.css`, `parent.css`, `responsive.css`).

## yagona-app/src (Expo)
- Корень: `App.js`, `index.js`, `app.config.js`, `eas.json` (сборки EAS), `assets/`.
- `src/api.js`, `config.js`, `session.js`, `theme.js`, `gradients.js` — клиент API, конфиг, сессия, тема.
- `navigation/` — `RootNavigator`, `MainTabs`.
- `screens/` — экраны ученика и общие.
- `teacher/` — экраны и логика учителя.
- `owner/` — раздел владельца центра (`screens`, `sheets`, `navigation`, `OwnerProvider`).
- `home/` — загрузка и кэш данных главной ученика.
- `components/`, `data/` — UI и данные.
- `i18n/` — переводы (student, teacher, owner, tutor и т.д.).
- Заметки: `README.md`, `DESIGN-NOTES.md`, `AGENTS.md`, `CLAUDE.md`.

## landing
- `index.html`, `styles.css`, `app.js`, `motion.js`, `demo.js` — страница и анимации.
- `build.mjs` — сборка в `dist/`; `vercel.json` — настройки деплоя; `assets/` — логотип и скриншоты.

## Что не в git
`.env*` (кроме примеров), `node_modules`, `dist`, `venv`, `*.sqlite3`, `media`, `.expo`, `*.ipa/apk/aab`, `*.rar/zip`, `_archive/`.
