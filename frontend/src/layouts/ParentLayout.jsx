import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { SectionSearch, UserMenu } from "@/components/layout/FigmaChrome";
import LanguageSwitch from "@/components/layout/LanguageSwitch";
import { LANGUAGE_EVENT } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import { listChildren, rememberChild, rememberedChild } from "@/services/parent";
import { switchStudentTenant } from "@/services/student";
import {
  IconBell,
  IconCalendar,
  IconFamily,
  IconGrades,
  IconHome,
  IconHomework,
  IconLogout,
  IconMore,
  IconUser,
  IconWallet,
} from "@/pages/student/icons";
import { LoadError } from "@/pages/student/parts";
import { CardSkeleton, FxEmpty } from "@/pages/student/fx";
import { tr } from "@/i18n/studentText";
import "@/styles/student.css";
import "@/styles/student-features.css";
import "@/styles/student-home.css";
import "@/styles/student-figma.css";
import "@/styles/student-profile.css";
import "@/styles/parent.css";

/* Same shell as the student cabinet (sx-*), with the sections a parent needs. */
const GROUPS = [
  {
    label: tr("Ребёнок"),
    items: [
      { to: "/parent", label: tr("Главная"), icon: IconHome, end: true },
      { to: "/parent/schedule", label: tr("Расписание"), icon: IconCalendar },
      { to: "/parent/progress", label: tr("Оценки и посещаемость"), icon: IconGrades },
      { to: "/parent/homework", label: tr("Домашние задания"), icon: IconHomework },
      { to: "/parent/payments", label: tr("Оплаты"), icon: IconWallet },
    ],
  },
  {
    label: tr("Общение"),
    items: [{ to: "/parent/notifications", label: tr("Уведомления"), icon: IconBell }],
  },
  {
    label: tr("Аккаунт"),
    items: [{ to: "/parent/profile", label: tr("Профиль"), icon: IconUser }],
  },
];

const ALL_ITEMS = GROUPS.flatMap((group) => group.items);
const BOTTOM = ["/parent", "/parent/schedule", "/parent/progress", "/parent/payments"];

const HEADERS = [
  ["/parent/schedule", tr("Расписание"), tr("Уроки ребёнка по неделям")],
  ["/parent/progress", tr("Оценки и посещаемость"), tr("Результаты за последние 3 месяца")],
  ["/parent/homework", tr("Домашние задания"), tr("Что задали и что уже сдано")],
  ["/parent/payments", tr("Оплаты"), tr("Счета, платежи и абонементы")],
  ["/parent/notifications", tr("Уведомления"), tr("Сообщения учебного центра")],
  ["/parent/profile", tr("Профиль"), tr("Ваши данные и контакты центра")],
];

function defaultHeader(pathname) {
  const hit = HEADERS.find(([prefix]) => pathname.startsWith(prefix));
  return hit ? { title: hit[1], subtitle: hit[2] } : { title: tr("Главная"), subtitle: tr("Как учится ваш ребёнок") };
}

function parentName(user) {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
  return name || user?.phone || user?.email || tr("Родитель");
}

function firstName(fullName) {
  return String(fullName || "").split(" ")[0] || fullName;
}

/** Several children: a segmented switch above the page; the choice is remembered. */
function ChildSwitch({ items, current, onPick }) {
  if (items.length < 2) return null;
  return (
    <div className="pc-childbar">
      <span className="pc-childbar-label">{tr("Ребёнок")}</span>
      <div className="sx-tabs" role="tablist" aria-label={tr("Выбор ребёнка")}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === current}
            className={`sx-tab${item.id === current ? " is-active" : ""}`}
            onClick={() => onPick(item.id)}
          >
            {firstName(item.full_name)}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ParentLayout({ session, onLogout }) {
  // Labels live in module-level constants: a language switch reloads the cabinet (as for students).
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener(LANGUAGE_EVENT, reload);
    return () => window.removeEventListener(LANGUAGE_EVENT, reload);
  }, []);

  const location = useLocation();
  const navigate = useNavigate();
  const children = useAsync(listChildren, [session.tenantId]);
  const [childId, setChildId] = useState(rememberedChild);
  const [moreOpen, setMoreOpen] = useState(false);
  const [header, setHeaderState] = useState(() => defaultHeader(location.pathname));
  const setHeader = useCallback((next) => setHeaderState(next), []);

  useEffect(() => {
    setHeaderState(defaultHeader(location.pathname));
    setMoreOpen(false);
  }, [location.pathname]);

  const items = useMemo(() => children.data || [], [children.data]);
  const child = items.find((item) => item.id === childId) || items[0] || null;

  const pickChild = useCallback((id) => {
    rememberChild(id);
    setChildId(id);
  }, []);

  const membership = session.memberships.find((item) => String(item.tenant_id) === String(session.tenantId));
  const centerName = membership?.tenant_name || tr("Учебный центр");
  const name = parentName(session.user);
  const context = { session, centerName, parentName: name, child, children: items, pickChild, setHeader, onLogout };
  const bottomItems = BOTTOM.map((to) => ALL_ITEMS.find((item) => item.to === to));
  const moreItems = ALL_ITEMS.filter((item) => !BOTTOM.includes(item.to));
  const moreActive = moreItems.some((item) => location.pathname.startsWith(item.to));
  const onProfile = location.pathname.startsWith("/parent/profile");

  let content;
  if (children.loading) {
    content = (
      <div className="sx-page">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={4} />
      </div>
    );
  } else if (children.error) {
    content = <LoadError error={children.error} onRetry={children.reload} />;
  } else if (!child && !onProfile) {
    content = (
      <section className="sx-card pc-nochild">
        <FxEmpty
          icon={IconFamily}
          title={tr("Ребёнок пока не привязан")}
          body={tr("Попросите администратора центра привязать вашего ребёнка к вашему номеру телефона.")}
        />
      </section>
    );
  } else {
    content = (
      <>
        {onProfile ? null : <ChildSwitch items={items} current={child?.id} onPick={pickChild} />}
        <Outlet context={context} />
      </>
    );
  }

  return (
    <div className="st-shell sx-shell">
      <aside className="sx-side" aria-label={tr("Меню кабинета родителя")}>
        <Link to="/parent" className="sx-brand">
          <img src="/student/logo-mark.svg" alt="" width="40" height="40" />
          <span>
            <strong>Yagona</strong>
            <small>{tr("Кабинет родителя")}</small>
          </span>
        </Link>

        <nav className="sx-nav">
          {GROUPS.map((group) => (
            <div key={group.label} className="sx-nav-group">
              <span className="sx-nav-label">{group.label}</span>
              {group.items.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className="sx-nav-link">
                  <Icon size={20} />
                  <span>{label}</span>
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
          <Link to="/parent/notifications" className="sx-ibtn" aria-label={tr("Уведомления")}>
            <IconBell size={20} />
          </Link>
          <UserMenu
            name={name}
            subtitle={tr("Родитель · {p0}", { p0: centerName })}
            profileTo="/parent/profile"
            centers={session.memberships.map((item) => ({ id: item.tenant_id, name: item.tenant_name }))}
            currentCenter={session.tenantId}
            onPickCenter={(item) => {
              switchStudentTenant(item.id);
              navigate("/parent", { replace: true });
            }}
            onLogout={onLogout}
          />
        </header>

        <main className="st-content sx-content" key={`${session.tenantId}:${child?.id || ""}`}>
          {content}
        </main>
      </div>

      <nav className="sx-bottom" aria-label={tr("Навигация")}>
        {bottomItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="sx-bottom-link">
            <span className="sx-bottom-icon">
              <Icon size={22} />
            </span>
            <span>{to === "/parent/progress" ? tr("Оценки") : label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={`sx-bottom-link${moreActive || moreOpen ? " active" : ""}`}
          aria-expanded={moreOpen}
          aria-controls="pc-more-sheet"
          onClick={() => setMoreOpen((value) => !value)}
        >
          <span className="sx-bottom-icon">
            <IconMore size={22} />
          </span>
          <span>{tr("Ещё")}</span>
        </button>
      </nav>

      {moreOpen ? (
        <>
          <button type="button" className="sx-more-scrim" aria-label={tr("Закрыть")} onClick={() => setMoreOpen(false)} />
          <div className="sx-more-sheet" id="pc-more-sheet" role="dialog" aria-label={tr("Ещё разделы")}>
            <span className="sx-more-handle" aria-hidden="true" />
            {moreItems.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className="sx-more-link">
                <span className="sx-more-icon">
                  <Icon size={20} />
                </span>
                {label}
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
