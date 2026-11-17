# Yagona — frontend (`yagona-admin`)

Одно SPA для всех кабинетов: платформа Yagona, кабинет учебного центра (владелец, ресепшн, бухгалтер), учитель, ученик. React 19 + Vite 6 + react-router 7; интерфейс UZ / RU / EN.

Общая документация проекта — `../README.md` и `../docs/` (архитектура, роли, разработка).

## Кабинеты

| Кабинет | Кто | URL | Оболочка |
|---|---|---|---|
| Платформа | `user.is_superuser` | `/super/*` | `layouts/SuperAdminLayout.jsx` |
| Центр | `owner`, `admin` (ресепшн), `accountant` | `/education/:slug/*` | `layouts/ReceptionShell.jsx` — меню по роли |
| Учитель | `teacher` | `/education/:slug/*` | `layouts/TeacherShell.jsx` |
| Ученик | `student` | `/student/*` | `layouts/StudentLayout.jsx` |

Доступ к разделам — `src/utils/roleAccess.js` (`CAPABILITIES`, `SEGMENT_CAPABILITY`).

## Запуск

```powershell
npm install
npm run dev        # http://localhost:5175
npm run build      # сборка в dist/
npm run preview    # просмотр сборки на 5175
```

API: по умолчанию `/api/v1`; Vite проксирует `/api` и `/media` на `http://127.0.0.1:8000` (`vite.config.js`). Прокси на другой порт бэкенда — `API_PROXY_TARGET` (например `http://127.0.0.1:8010`). Другой адрес API без прокси — переменная `VITE_API_BASE` в `.env` (файл в `.gitignore`).

## Структура

```
src/
  main.jsx                BrowserRouter + App
  app/App.jsx             сессия: центр по URL/поддомену, переведённые зоны, logout
  app/routes/             index.jsx — таблицы маршрутов; guards.jsx — RoleGuard, TeacherSwitch,
                          SuperGuard, редиректы; pages.js — lazy-импорты экранов
  layouts/                AuthLayout, EducationAdminLayout, ReceptionShell, TeacherShell,
                          StudentLayout, SuperAdminLayout
  pages/
    auth/                 вход и выбор центра
    education-admin/      страницы центра; resepshen_yagona/ — ресепшн; teachers_account/ — учитель
    student/              кабинет ученика
    super-admin/          платформа
  components/             ui/ (Banner, DataTable, Button, ErrorState, useToast…), layout/, schedule/
  hooks/                  useAuth, useAsync, useCabinetHeader, useUnsavedChanges
  services/
    api/client.js         fetch-клиент: JWT + refresh, X-Tenant-ID, таймауты 30/120 с, GET-кэш 15 с
    api/paginate.js       getList, fetchAll, buildQuery, lessonsWindowPath, attendanceForLessons
    auth/ tenant/ student/
  i18n/                   t(), translated(), formatDateTime; messages/*.js — тексты { ru, uz, en }
  utils/                  roleAccess, routes, format, exportExcel
  constants/              APP_MODES, ROLES, подписи статусов
  styles.css, styles/     tokens.css, reception-figma.css (дизайн кабинетов центра), teacher*, student*, …
```

## Правила

- Списки с API — через `getList()` (идёт по всем страницам), не одним `api.get(...?page_size=…)`.
- Даты для фильтров — по локальным суткам, не `toISOString().slice(0, 10)`.
- Новые тексты — ключами `t("ns.key")` на трёх языках; кабинет ученика и платформа пока только на русском.
- Новая страница: `pages.js` → `EDUCATION_ROUTES` в `routes/index.jsx` → capability в `roleAccess.js` → пункт меню в оболочке. Подробно — `../docs/DEVELOPMENT.md`.
