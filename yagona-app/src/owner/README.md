# Кабинет владельца учебного центра

Всё, что видит пользователь с ролью `owner`, лежит в этой папке. Кабинет ученика
(`src/screens`, `src/home`, `src/data/StudyProvider.js`) отсюда не импортируется.

## Карта файлов

| Файл | Что внутри |
|---|---|
| `OwnerProvider.js` | Текущий центр, список центров и ролей, переключение центра |
| `useQuery.js` | Хук загрузки одного GET-запроса: загрузка, обновление, ошибка; `listPath()` |
| `format.js` | Чистые функции: статусы счетов/уроков/учеников, имена, даты, тексты ошибок |
| `ui.js` | Общие компоненты: `QueryState`, `StatTile`, `ListCard`/`ListItem`, `CenterSwitcher`, `BrandPattern` |
| `navigation/OwnerTabs.js` | Нижние вкладки: Сводка, Ученики, Расписание, Финансы, Ещё |
| `navigation/screens.js` | Экраны, которые открываются поверх вкладок |
| `screens/*.js` | Сами экраны, по одному файлу на экран |

Подключение к приложению — одно место: `src/navigation/RootNavigator.js`
(`navigation/OwnerNavigator.js` открывается, когда роль в текущем центре — `owner`,
`admin` или `accountant`, см. `OWNER_ROLES` и `cabinetFor()` в `src/api.js`).
Тексты — `src/i18n/owner.js` (uz / ru / en, ключи `own*`).
Офлайн-демо владельца пока нет: демо-вход (`demo`) открывает только кабинет ученика.

## Экраны и запросы к API

| Экран | Запросы `/api/v1` |
|---|---|
| Сводка `OwnerDashboardScreen` | `GET /dashboard/summary`, `GET /lessons` за сегодня |
| Итоги дня `OwnerDayScreen` | `GET /lessons` за день, `/attendance?lesson__in=`, `/enrollments?status=active`, `/payments`, `/invoices`, `/students`, `/staff` |
| Должники `OwnerDebtorsScreen` | `GET /invoices`, `/students`; **`POST /notifications/send`** одному ученику (напоминание) |
| Ученики `OwnerStudentsScreen` → `OwnerStudentScreen` | `GET /students`, `/enrollments?student=`, `/groups`, `/invoices?student=` |
| Расписание `OwnerScheduleScreen` | `GET /lessons?starts_at_from=&starts_at_to=` (неделя) |
| Финансы `OwnerFinanceScreen` | `GET /invoices`, `/payments`, `/students`; **`POST /payments`** (принять оплату) |
| Группы и курсы `OwnerGroupsScreen` | `GET /groups`, `/courses`, `/staff` |
| Сотрудники `OwnerStaffScreen` | `GET /staff` |
| CRM-лиды `OwnerLeadsScreen` | `GET /lead-stages`, `/leads`; **`PATCH /leads/:id`** (сменить этап) |
| Уведомления `OwnerNotificationsScreen`, `OwnerComposeScreen` | `GET /notifications/sent`; **`POST /notifications/send`** |
| Профиль центра `OwnerCenterScreen` | `GET /tenant/settings`; **`PATCH /tenant/settings`** |

Каждый запрос идёт с `Authorization: Bearer …` и `X-Tenant-ID`. Права проверяет
бэкенд; приложение только прячет то, что роли всё равно недоступно (403 показывается
как «Нет доступа»).

## Как проверить руками

1. Бэкенд: `venv\Scripts\python.exe manage.py migrate`, `seed_full_demo`, затем
   `runserver 0.0.0.0:8000`. Логины демо-сотрудников — в `Backend-main/README.md`.
2. Приложение: `npx expo start --android`.
3. Без бэкенда: на экране входа (только dev-сборка) «Демо: кабинет владельца центра».

Чек-лист:

- [ ] Вход владельцем открывает вкладки владельца, учеником — кабинет ученика
- [ ] Карточка центра → переключение между центрами и ролями (в демо: 2 центра + ученик)
- [ ] Сводка: цифры, «Требует внимания», плитки ведут в нужные разделы, «?» открывает подсказку
- [ ] Итоги дня: «Сегодня / Вчера», получено, посещаемость, уроки без отметки → звонок учителю, кто пропустил
- [ ] Должники: сумма и дни просрочки, «Напомнить» (с подтверждением, второй раз не отправляется), звонок
- [ ] Ученики: поиск по имени и телефону, фильтр по статусу, карточка ученика
- [ ] Расписание: смена недели и дня, «Сегодня»
- [ ] Финансы: фильтры счетов, «Принять оплату» по неоплаченному счёту, вкладка платежей
- [ ] Лиды: фильтр по этапу, «Сменить этап», звонок
- [ ] Уведомления: отправить всем и группе, объявление появляется в списке
- [ ] Профиль центра: «Изменить» → «Сохранить», ошибки полей показываются под полем
- [ ] Без сети: экран ошибки с «Повторить»; потянуть вниз — обновление
- [ ] Тёмная тема и узбекский язык (Ещё → Настройки)

## Безопасность

- Токены — только в SecureStore (`src/session.js`), в release-сборке API только по https (`src/config.js`).
- Демо-входы (`demo`, `demo-owner`, кнопки на экране входа) существуют только в dev-сборке.
- Ссылки из данных сервера открываются только со схемами `https`, `http`, `tel`, `mailto`, `tg` (`src/openLink.js`).
- Оплата отправляется с одноразовым `idempotency_key`: повторное нажатие или обрыв сети не спишут оплату дважды.
- Правка профиля центра отправляет только изменённые поля; реквизиты меняются только в веб-кабинете.
