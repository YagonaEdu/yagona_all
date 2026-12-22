import { useState } from "react";
import { Skeleton, useToast } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { tr } from "@/i18n/studentText";
import { getParentProfile } from "@/services/parent";
import { changeMyPassword } from "@/services/student";
import { formatUzPhone } from "@/utils/format";
import { safeHref } from "@/utils/safeUrl";
import { Badge, FxEmpty, initialsOf } from "@/pages/student/fx";
import { IconBuilding, IconFamily, IconLogout, IconMail, IconPhone } from "@/pages/student/icons";
import { LoadError, useCabinetHeader } from "@/pages/student/parts";
import { useParentCabinet } from "./parts";

const TABS = [
  ["children", tr("Дети")],
  ["centre", tr("Контакты центра")],
  ["security", tr("Безопасность")],
];

const RELATION_LABELS = { mother: tr("Мама"), father: tr("Папа"), parent: tr("Родитель"), guardian: tr("Опекун") };

function phone(value) {
  return value ? formatUzPhone(value) || value : "—";
}

function Field({ label, children, hint }) {
  return (
    <label className="fpr-field">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

function ChildrenList({ items }) {
  if (!items.length) {
    return <FxEmpty icon={IconFamily} title={tr("Ребёнок пока не привязан")} body={tr("Попросите администратора центра привязать вашего ребёнка к вашему номеру телефона.")} />;
  }
  return (
    <ul className="pc-children">
      {items.map((child) => (
        <li key={child.id} className="pc-child">
          <div className="pc-child-head">
            <span className="fpr-mini-av">{initialsOf(child.full_name)}</span>
            <span className="sx-row-copy">
              <strong>{child.full_name}</strong>
              <span>{child.relationship
                  ? tr("Вы: {p0}", { p0: RELATION_LABELS[child.relationship.toLowerCase()] || child.relationship })
                  : tr("Ваш ребёнок")}</span>
            </span>
          </div>
          {child.groups.length ? (
            <ul className="sx-rows">
              {child.groups.map((group) => (
                <li key={group.id}>
                  <div className="sx-row">
                    <span className="sx-row-copy">
                      <strong>{group.course}</strong>
                      <span>
                        {group.name}
                        {group.teacher ? tr(" · преподаватель {p0}", { p0: group.teacher }) : ""}
                      </span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sx-muted">{tr("Пока не записан в группу.")}</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function CentreContacts({ centre }) {
  const rows = [
    [IconPhone, tr("Телефон"), centre.phone, centre.phone && `tel:${centre.phone}`],
    [IconPhone, tr("Второй телефон"), centre.phone_secondary, centre.phone_secondary && `tel:${centre.phone_secondary}`],
    [IconMail, "Email", centre.email, centre.email && `mailto:${centre.email}`],
    [IconMail, "Telegram", centre.telegram, centre.telegram && `https://t.me/${encodeURIComponent(centre.telegram.replace(/^@/, ""))}`],
    [IconBuilding, tr("Адрес"), centre.address, null],
  ].filter(([, , value]) => value);
  if (!rows.length) return <FxEmpty icon={IconBuilding} title={tr("Контакты центра не указаны")} />;
  return (
    <ul className="sx-rows">
      {rows.map(([Icon, label, value, href]) => (
        <li key={label}>
          <div className="sx-row">
            <span className="sx-row-icon">
              <Icon size={18} />
            </span>
            <span className="sx-row-copy">
              <span>{label}</span>
              <strong>{label.includes(tr("Телефон")) || label === tr("Второй телефон") ? phone(value) : value}</strong>
            </span>
            {safeHref(href) ? (
              <a className="sx-btn sx-btn-soft sx-btn-sm" href={safeHref(href)} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer noopener">
                {tr("Связаться")}
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function SecurityForm({ toast }) {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.next.length < 8) return setError(tr("Новый пароль должен быть не короче 8 символов."));
    if (form.next !== form.confirm) return setError(tr("Пароли не совпадают."));
    setBusy(true);
    try {
      await changeMyPassword(form.current, form.next);
      setForm({ current: "", next: "", confirm: "" });
      toast(tr("Пароль обновлён"));
    } catch (err) {
      setError(err.message || tr("Не удалось сменить пароль"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="fpr-form" onSubmit={submit} noValidate>
      <p className="sx-muted">{tr("Центр выдал вам временный пароль — замените его на свой.")}</p>
      <div className="fpr-grid is-narrow">
        <Field label={tr("Текущий пароль")}>
          <input type="password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <span />
        <Field label={tr("Новый пароль")} hint={tr("Минимум 8 символов")}>
          <input type="password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label={tr("Повторите пароль")}>
          <input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
        </Field>
      </div>
      {error ? <p className="fpr-error" role="alert">{error}</p> : null}
      <div className="fpr-actions">
        <button type="submit" className="sx-btn sx-btn-primary" disabled={busy || !form.current || !form.next}>
          {busy ? tr("Сохраняем…") : tr("Сменить пароль")}
        </button>
      </div>
    </form>
  );
}

export default function ParentProfilePage() {
  const { session, centerName, onLogout } = useParentCabinet();
  const profile = useAsync(getParentProfile, [session.tenantId]);
  const [tab, setTab] = useState("children");
  const [toast, showToast] = useToast();
  useCabinetHeader(tr("Профиль"), tr("Ваши данные и контакты центра"));

  if (profile.error) return <LoadError error={profile.error} onRetry={profile.reload} />;
  const data = profile.data;
  const loading = profile.loading;

  return (
    <div className="fpr-layout">
      <aside className="sx-card fpr-card">
        <div className="fpr-band" aria-hidden="true" />
        <div className="fpr-avatar-wrap">
          {loading ? <Skeleton width={96} height={96} radius={48} /> : <span className="fpr-avatar">{initialsOf(data.full_name)}</span>}
        </div>
        <div className="fpr-name">
          <h2>{loading ? <Skeleton width={180} height={22} /> : data.full_name}</h2>
          <p>
            {tr("Родитель ·")} {centerName}
          </p>
          <div className="fpr-badges">
            <Badge tone="teal">{tr("Доступ открыт")}</Badge>
          </div>
        </div>
        <dl className="fpr-stats">
          <div>
            <dd>{loading ? "—" : data.children.length}</dd>
            <dt>{tr("детей")}</dt>
          </div>
          <div>
            <dd>{loading ? "—" : data.children.reduce((sum, child) => sum + child.groups.length, 0)}</dd>
            <dt>{tr("групп")}</dt>
          </div>
        </dl>
        <ul className="fpr-contacts">
          <li>
            <IconPhone size={16} />
            <span>{tr("Телефон")}</span>
            <b>{phone(data?.phone)}</b>
          </li>
          <li>
            <IconMail size={16} />
            <span>Email</span>
            <b>{data?.email || "—"}</b>
          </li>
          <li>
            <IconBuilding size={16} />
            <span>{tr("Центр")}</span>
            <b>{centerName}</b>
          </li>
        </ul>
        <button type="button" className="sx-btn sx-btn-outline fpr-logout" onClick={onLogout}>
          <IconLogout size={18} />
          {tr("Выйти из аккаунта")}
        </button>
      </aside>

      <section className="sx-card fpr-main">
        <div className="sx-tabs" role="tablist" aria-label={tr("Разделы профиля")}>
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`sx-tab${tab === key ? " is-active" : ""}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {loading ? (
          <Skeleton lines={6} height={40} />
        ) : tab === "children" ? (
          <ChildrenList items={data.children} />
        ) : tab === "centre" ? (
          <CentreContacts centre={data.centre} />
        ) : (
          <SecurityForm toast={showToast} />
        )}
      </section>
      {toast}
    </div>
  );
}
