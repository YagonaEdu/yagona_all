import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { SectionSearch, UserMenu } from "@/components/layout/FigmaChrome";
import LanguageSwitch from "@/components/layout/LanguageSwitch";
import { LANGUAGE_EVENT } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import {
  getMyCard,
  loadHomework,
  refreshStudentMemberships,
  switchStudentTenant,
  unreadNotificationsCount,
} from "@/services/student";
import { homeworkState } from "@/pages/student/parts";
import {
  IconBell,
  IconCalendar,
  IconCards,
  IconCheck,
  IconCourses,
  IconGrades,
  IconHome,
  IconHomework,
  IconLogout,
  IconMore,
  IconUser,
  IconWallet,
} from "@/pages/student/icons";
import { IconMath } from "@/pages/student/math/mathIcons";
import "@/styles/student.css";
import "@/styles/student-features.css";
import "@/styles/student-learning.css";
import "@/styles/student-vocab.css";
import "@/styles/student-home.css";
import "@/styles/student-profile.css";
import "@/styles/student-figma.css";
import "@/styles/student-tutor.css";
import { IconSpark } from "@/pages/student/TutorPage";

import { tr } from "@/i18n/studentText";

/* Sidebar groups follow the Figma «Кабинет студента» frame. */
const GROUPS = [
  {
    label: tr("Обучение"),
    items: [
      { to: "/student", label: tr("Главная"), icon: IconHome, end: true },
      // Yagona AI: highlighted, right under Home.
      { to: "/student/tutor", label: "Yagona AI", icon: IconSpark, ai: true },
      { to: "/student/schedule", label: tr("Расписание"), icon: IconCalendar },
      { to: "/student/courses", label: tr("Мои курсы"), icon: IconCourses },
      { to: "/student/homework", label: tr("Домашние задания"), icon: IconHomework, count: "homework" },
      { to: "/student/vocab", label: tr("Словарь"), icon: IconCards },
      { to: "/student/self-tests", label: tr("Проверь себя"), icon: IconCheck },
      { to: "/student/math", label: tr("Математика"), icon: IconMath },
      { to: "/student/grades", label: tr("Оценки и посещаемость"), icon: IconGrades },
      { to: "/student/payments", label: tr("Оплаты"), icon: IconWallet },
    ],
  },
  {
    label: tr("Общение"),
    items: [{ to: "/student/notifications", label: tr("Уведомления"), icon: IconBell, count: "unread" }],
  },
  {
    label: tr("Аккаунт"),
    items: [{ to: "/student/profile", label: tr("Профиль"), icon: IconUser }],
  },
];

const ALL_ITEMS = GROUPS.flatMap((group) => group.items);

/* Mobile bottom bar (Figma mobile): 4 main sections + «Ещё». */
const BOTTOM = ["/student", "/student/schedule", "/student/tutor", "/student/homework"];

/* Fallback header per route; pages refine it through useCabinetHeader(). */
const HEADERS = [
  ["/student/tutor", "Yagona AI", tr("Личный репетитор — 24/7")],
  ["/student/schedule", tr("Расписание"), tr("Ваши уроки по неделям")],
  ["/student/courses", tr("Мои курсы"), tr("Курсы и материалы")],
  ["/student/homework/", tr("Домашнее задание"), ""],
  ["/student/homework", tr("Домашние задания"), tr("Задания ваших групп")],
  ["/student/vocab", tr("Словарь"), tr("Слова и тренировки")],
  ["/student/self-tests", tr("Проверь себя"), tr("Тесты по словарю и материалам курса")],
  ["/student/math", tr("Математика"), tr("Уроки, практика и тесты")],
  ["/student/grades", tr("Оценки и посещаемость"), tr("Ваши результаты")],
  ["/student/attendance", tr("Оценки и посещаемость"), tr("Ваши результаты")],
  ["/student/materials", tr("Материалы"), tr("Файлы и ссылки от преподавателей")],
  ["/student/payments", tr("Оплаты"), tr("Баланс и история платежей")],
  ["/student/notifications", tr("Уведомления"), tr("Сообщения учебного центра")],
  ["/student/profile", tr("Профиль"), tr("Личные данные и настройки")],
];

const UNREAD_POLL_MS = 60000;
const HOMEWORK_POLL_MS = 300000;

function defaultHeader(pathname) {
  const hit = HEADERS.find(([prefix]) => pathname.startsWith(prefix));
  return hit ? { title: hit[1], subtitle: hit[2] } : { title: tr("Главная"), subtitle: tr("Обзор обучения") };
}

function displayName(card, user) {
  if (card?.full_name) return card.full_name;
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  return name || user?.phone || user?.email || tr("Ученик");
}

function Count({ value }) {
  if (!value) return null;
  return <span className="sx-count">{value > 99 ? "99+" : value}</span>;
}

export default function StudentLayout({ session, onLogout }) {
  // Many student labels sit in module-level constants that are read once: a language switch
  // reloads the cabinet so every screen and date follows the new language.
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener(LANGUAGE_EVENT, reload);
    return () => window.removeEventListener(LANGUAGE_EVENT, reload);
  }, []);
  const membership = useMemo(
    () =>
      session.memberships.find((item) => String(item.tenant_id) === String(session.tenantId)) ||
      null,
    [session.memberships, session.tenantId],
  );
  const card = useAsync(getMyCard, [session.tenantId]);
  const location = useLocation();
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [homeworkDue, setHomeworkDue] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  const [header, setHeaderState] = useState(() => defaultHeader(location.pathname));

  const setHeader = useCallback((next) => setHeaderState(next), []);

  useEffect(() => {
    setHeaderState(defaultHeader(location.pathname));
    setMoreOpen(false);
  }, [location.pathname]);

  const refreshUnread = useCallback(() => {
    unreadNotificationsCount()
      .then(setUnread)
      .catch(() => {
        /* badge is best-effort */
      });
  }, []);

  const refreshHomework = useCallback(() => {
    loadHomework()
      .then((rows) =>
        setHomeworkDue(rows.filter((row) => ["todo", "draft", "returned"].includes(homeworkState(row))).length),
      )
      .catch(() => {
        /* badge is best-effort */
      });
  }, []);

  useEffect(() => {
    refreshUnread();
    refreshHomework();
    const unreadId = setInterval(refreshUnread, UNREAD_POLL_MS);
    const homeworkId = setInterval(refreshHomework, HOMEWORK_POLL_MS);
    const onFocus = () => {
      refreshUnread();
      refreshHomework();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(unreadId);
      clearInterval(homeworkId);
      window.removeEventListener("focus", onFocus);
    };
  }, [refreshUnread, refreshHomework, session.tenantId]);

  useEffect(() => {
    let alive = true;
    refreshStudentMemberships()
      .then((list) => {
        if (!alive) return;
        if (!list.length) {
          onLogout();
          return;
        }
        if (!list.some((item) => String(item.tenant_id) === String(session.tenantId))) {
          switchStudentTenant(list[0].tenant_id);
        }
      })
      .catch(() => {
        /* keep the cached list; page-level requests surface real errors */
      });
    return () => {
      alive = false;
    };
    // Re-validate only on mount; switching centres is driven by the user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const name = displayName(card.data, session.user);
  const centerName = membership?.tenant_name || tr("Учебный центр");
  const counts = { unread, homework: homeworkDue };
  const context = {
    session,
    membership,
    centerName,
    card,
    studentName: name,
    onLogout,
    unread,
    refreshUnread,
    refreshHomework,
    setHeader,
  };
  const bottomItems = BOTTOM.map((to) => ALL_ITEMS.find((item) => item.to === to));
  const moreItems = ALL_ITEMS.filter((item) => !BOTTOM.includes(item.to));
  const moreActive = moreItems.some((item) => location.pathname.startsWith(item.to));

  return (
    <div className="st-shell sx-shell">
      <aside className="sx-side" aria-label={tr("Меню кабинета студента")}>
        <Link to="/student" className="sx-brand">
          <img src="/student/logo-mark.svg" alt="" width="40" height="40" />
          <span>
            <strong>Yagona</strong>
            <small>{tr("Кабинет студента")}</small>
          </span>
        </Link>

        <nav className="sx-nav">
          {GROUPS.map((group) => (
            <div key={group.label} className="sx-nav-group">
              <span className="sx-nav-label">{group.label}</span>
              {group.items.map(({ to, label, icon: Icon, end, count, ai }) => (
                <NavLink key={to} to={to} end={end} className={`sx-nav-link${ai ? " is-ai" : ""}`}>
                  <Icon size={20} />
                  <span>{label}</span>
                  {count ? <Count value={counts[count]} /> : null}
                  {ai ? <span className="tu-badge">AI</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <button type="button" className="sx-nav-link sx-logout" onClick={onLogout}>
          <IconLogout size={20} />
          <span>{tr("Выйти")}</span>
        </button>
      </aside>

      <div className="sx-main">
        <header className="sx-top">
          <div className="sx-top-title">
            <h1>{header.title}</h1>
            {header.subtitle ? <p>{header.subtitle}</p> : null}
          </div>
          <SectionSearch items={ALL_ITEMS} />
          <LanguageSwitch variant="compact" />
          <Link
            to="/student/notifications"
            className="sx-ibtn"
            aria-label={tr("Уведомления{p0}", { p0: unread ? tr(": {p0} новых", { p0: unread }) : "" })}
          >
            <IconBell size={20} />
            {unread ? <span className="sx-dot" aria-hidden="true" /> : null}
          </Link>
          <UserMenu
            name={name}
            subtitle={tr("Студент · {p0}", { p0: centerName })}
            profileTo="/student/profile"
            centers={session.memberships.map((item) => ({ id: item.tenant_id, name: item.tenant_name }))}
            currentCenter={session.tenantId}
            onPickCenter={(item) => {
              switchStudentTenant(item.id);
              navigate("/student", { replace: true });
            }}
            onLogout={onLogout}
          />
        </header>

        <main className="st-content sx-content" key={session.tenantId}>
          <Outlet context={context} />
        </main>
        {/* Yagona AI is one click away from every page (desktop; phones use the bottom bar). */}
        {!location.pathname.startsWith("/student/tutor") ? (
          <Link to="/student/tutor" className="tu-fab" aria-label="Yagona AI">
            <span className="tu-fab-icon" aria-hidden="true">
              <IconSpark size={20} />
            </span>
            Yagona AI
          </Link>
        ) : null}
      </div>

      <nav className="sx-bottom" aria-label={tr("Навигация")}>
        {bottomItems.map(({ to, label, icon: Icon, end, count, ai }) => (
          <NavLink key={to} to={to} end={end} className={`sx-bottom-link${ai ? " is-ai" : ""}`}>
            <span className="sx-bottom-icon">
              <Icon size={22} />
              {count && counts[count] ? <span className="sx-bottom-badge">{counts[count]}</span> : null}
            </span>
            <span>{to === "/student/homework" ? tr("Задания") : label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={`sx-bottom-link${moreActive || moreOpen ? " active" : ""}`}
          aria-expanded={moreOpen}
          aria-controls="sx-more-sheet"
          onClick={() => setMoreOpen((value) => !value)}
        >
          <span className="sx-bottom-icon">
            <IconMore size={22} />
            {unread ? <span className="sx-bottom-badge">{unread}</span> : null}
          </span>
          <span>{tr("Ещё")}</span>
        </button>
      </nav>

      {moreOpen ? (
        <>
          <button type="button" className="sx-more-scrim" aria-label={tr("Закрыть")} onClick={() => setMoreOpen(false)} />
          <div className="sx-more-sheet" id="sx-more-sheet" role="dialog" aria-label={tr("Ещё разделы")}>
            <span className="sx-more-handle" aria-hidden="true" />
            {moreItems.map(({ to, label, icon: Icon, count }) => (
              <NavLink key={to} to={to} className="sx-more-link">
                <span className="sx-more-icon">
                  <Icon size={20} />
                </span>
                {label}
                {count ? <Count value={counts[count]} /> : null}
              </NavLink>
            ))}
            <button type="button" className="sx-more-link is-danger" onClick={onLogout}>
              <span className="sx-more-icon">
                <IconLogout size={20} />
              </span>
              {tr("Выйти")}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
