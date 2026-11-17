import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Skeleton, useToast } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { setSession } from "@/services/api/client";
import {
  changeMyPassword,
  deleteMyPhoto,
  getMe,
  listAttendance,
  listGroups,
  listMyGuardians,
  loadHomework,
  switchStudentTenant,
  updateMe,
  uploadMyPhoto,
} from "@/services/student";
import { formatDate, formatUzPhone } from "@/utils/format";
import { IconBuilding, IconFamily, IconLogout, IconMail, IconPhone, IconUpload } from "./icons";
import { LoadError, attendanceStats, homeworkState, useStudentCabinet, useCabinetHeader } from "./parts";
import { Badge, FxEmpty, initialsOf } from "./fx";

import { tr } from "@/i18n/studentText";

const TABS = [
  ["personal", tr("Личные данные")],
  ["security", tr("Безопасность")],
  ["centers", tr("Учебные центры")],
  ["family", tr("Родители")],
];
const RELATION_LABELS = { mother: tr("Мама"), father: tr("Папа"), parent: tr("Родитель"), guardian: tr("Опекун") };
const STATUS = { active: ["teal", tr("Активен")], inactive: ["grey", tr("Неактивен")], archived: ["grey", tr("В архиве")] };
const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

function phone(value) {
  return value ? formatUzPhone(value) || value : "—";
}

async function loadProfile() {
  const [me, groups, attendance, homework, guardians] = await Promise.all([
    getMe(),
    listGroups().catch(() => []),
    listAttendance().catch(() => []),
    loadHomework().catch(() => []),
    listMyGuardians().catch(() => []),
  ]);
  return { me, groups, attendance, homework, guardians };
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

function PersonalForm({ me, student, onSaved, toast }) {
  const initial = {
    first_name: me.first_name || "",
    last_name: me.last_name || "",
    phone: me.phone || "",
    email: me.email || "",
  };
  const [form, setForm] = useState(initial);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const dirty = Object.keys(initial).some((key) => form[key] !== initial[key]);
  // The server asks for the password before the sign-in phone or email moves.
  const contactsChanged = form.phone !== initial.phone || form.email !== initial.email;

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const changed = Object.fromEntries(Object.entries(form).filter(([key, value]) => value !== initial[key]));
      if (contactsChanged) changed.current_password = password;
      const user = await updateMe(changed);
      setPassword("");
      onSaved(user);
      toast(tr("Изменения сохранены"));
    } catch (error) {
      const details = error.payload?.details || error.payload || {};
      setErrors(typeof details === "object" ? details : {});
      toast(error.message || tr("Не удалось сохранить"), "error");
    } finally {
      setBusy(false);
    }
  }

  const err = (key) => {
    const value = errors[key];
    return Array.isArray(value) ? value.join(" ") : value;
  };

  return (
    <form className="fpr-form" onSubmit={save} noValidate>
      <div className="fpr-grid">
        <Field label={tr("Имя")} hint={err("first_name")}>
          <input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} autoComplete="given-name" />
        </Field>
        <Field label={tr("Фамилия")} hint={err("last_name")}>
          <input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} autoComplete="family-name" />
        </Field>
        <Field label={tr("Телефон")} hint={err("phone") || tr("Используется для входа")}>
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" autoComplete="tel" />
        </Field>
        <Field label="Email" hint={err("email")}>
          <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" />
        </Field>
        <Field label={tr("Дата рождения")} hint={tr("Меняет администратор центра")}>
          <input value={student?.birth_date ? formatDate(student.birth_date) : tr("Не указана")} readOnly disabled />
        </Field>
        <Field label={tr("ФИО в центре")} hint={tr("Как записано в карточке ученика")}>
          <input value={student?.full_name || "—"} readOnly disabled />
        </Field>
        {contactsChanged ? (
          <Field label={tr("Текущий пароль")} hint={err("current_password") || tr("Нужен, чтобы сменить телефон или email для входа")}>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
        ) : null}
      </div>
      <div className="fpr-actions">
        <button
          type="button"
          className="sx-btn sx-btn-outline"
          disabled={!dirty || busy}
          onClick={() => {
            setForm(initial);
            setPassword("");
          }}
        >
          {tr("Отмена")}
        </button>
        <button type="submit" className="sx-btn sx-btn-primary" disabled={!dirty || busy || (contactsChanged && !password)}>
          {busy ? tr("Сохраняем…") : tr("Сохранить изменения")}
        </button>
      </div>
    </form>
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
      <p className="sx-muted">{tr("После смены пароля используйте новый при следующем входе.")}</p>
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

function CentersList({ session }) {
  const navigate = useNavigate();
  return (
    <ul className="fpr-centers" role="radiogroup" aria-label={tr("Учебный центр")}>
      {session.memberships.map((item) => {
        const active = String(item.tenant_id) === String(session.tenantId);
        return (
          <li key={item.id}>
            <button
              type="button"
              role="radio"
              aria-checked={active}
              className={`fpr-center${active ? " is-active" : ""}`}
              onClick={() => {
                if (active) return;
                switchStudentTenant(item.tenant_id);
                navigate("/student", { replace: true });
              }}
            >
              <span className="sx-row-icon">
                <IconBuilding size={20} />
              </span>
              <span className="sx-row-copy">
                <strong>{item.tenant_name}</strong>
                <span>{active ? tr("Текущий центр") : tr("Нажмите, чтобы переключиться")}</span>
              </span>
              <span className="sx-radio" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function FamilyList({ guardians }) {
  if (!guardians.length) return <FxEmpty icon={IconFamily} title={tr("Контакты родителей не указаны")} body={tr("Попросите администратора центра добавить их.")} />;
  return (
    <ul className="sx-rows">
      {guardians.map((item) => (
        <li key={item.id}>
          <div className="sx-row">
            <span className="fpr-mini-av">{initialsOf(item.full_name)}</span>
            <span className="sx-row-copy">
              <strong>{item.full_name}</strong>
              <span>
                {RELATION_LABELS[item.relationship?.toLowerCase()] || item.relationship || tr("Контакт")}
                {item.is_primary ? tr(" · основной") : ""}
              </span>
            </span>
            <a className="sx-link" href={`tel:${item.phone}`}>
              {phone(item.phone)}
            </a>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function StudentProfilePage() {
  const { card, session, centerName, onLogout } = useStudentCabinet();
  const profile = useAsync(loadProfile, [session.tenantId]);
  const [tab, setTab] = useState("personal");
  const [me, setMe] = useState(null);
  const [toast, showToast] = useToast();
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);
  useCabinetHeader(tr("Профиль"), tr("Личные данные и настройки"));

  useEffect(() => {
    if (profile.data?.me) setMe(profile.data.me);
  }, [profile.data]);

  function savedUser(user) {
    setMe(user);
    setSession({ user: { ...session.user, ...user } });
  }

  async function pickPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return showToast(tr("Выберите фото JPG, PNG или WEBP"), "error");
    if (file.size > 5 * 1024 * 1024) return showToast(tr("Фото должно быть меньше 5 МБ"), "error");
    setPhotoBusy(true);
    try {
      savedUser(await uploadMyPhoto(file));
      showToast(tr("Фото обновлено"));
    } catch (error) {
      showToast(error.message || tr("Не удалось загрузить фото"), "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      savedUser(await deleteMyPhoto());
      showToast(tr("Фото удалено"));
    } catch (error) {
      showToast(error.message || tr("Не удалось удалить фото"), "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  if (profile.error) return <LoadError error={profile.error} onRetry={profile.reload} />;
  const loading = profile.loading || !me;
  const student = card.data;
  const fullName = [me?.first_name, me?.last_name].filter(Boolean).join(" ") || student?.full_name || tr("Ученик");
  const stats = attendanceStats(profile.data?.attendance);
  const homework = profile.data?.homework || [];
  const done = homework.filter((item) => ["submitted", "late", "graded"].includes(homeworkState(item))).length;
  const primary = (profile.data?.guardians || []).find((item) => item.is_primary) || profile.data?.guardians?.[0];
  const [statusTone, statusLabel] = STATUS[student?.status] || ["teal", tr("Активен")];

  return (
    <div className="fpr-layout">
      <aside className="sx-card fpr-card">
        <div className="fpr-band" aria-hidden="true" />
        <div className="fpr-avatar-wrap">
          {loading ? (
            <Skeleton width={96} height={96} radius={48} />
          ) : me.photo_url ? (
            <img className="fpr-avatar" src={me.photo_url} alt="" width="96" height="96" />
          ) : (
            <span className="fpr-avatar">{initialsOf(fullName)}</span>
          )}
          <button
            type="button"
            className="fpr-photo-btn"
            aria-label={tr("Загрузить фото")}
            disabled={photoBusy || loading}
            onClick={() => fileRef.current?.click()}
          >
            <IconUpload size={16} />
          </button>
          <input ref={fileRef} type="file" accept={PHOTO_TYPES.join(",")} hidden onChange={pickPhoto} />
        </div>
        <div className="fpr-name">
          <h2>{loading ? <Skeleton width={180} height={22} /> : fullName}</h2>
          <p>{tr("Студент ·")} {centerName}</p>
          <div className="fpr-badges">
            <Badge tone={statusTone}>{statusLabel}</Badge>
            {me?.photo_url ? (
              <button type="button" className="fpr-text-btn" onClick={removePhoto} disabled={photoBusy}>
                {tr("Удалить фото")}
              </button>
            ) : null}
          </div>
        </div>
        <dl className="fpr-stats">
          <div>
            <dd>{loading ? "—" : profile.data.groups.length}</dd>
            <dt>{tr("курсов")}</dt>
          </div>
          <div>
            <dd>{stats.rate == null ? "—" : `${stats.rate}%`}</dd>
            <dt>{tr("посещ.")}</dt>
          </div>
          <div>
            <dd>{loading ? "—" : done}</dd>
            <dt>{tr("заданий")}</dt>
          </div>
        </dl>
        <ul className="fpr-contacts">
          <li>
            <IconPhone size={16} />
            <span>{tr("Телефон")}</span>
            <b>{phone(me?.phone || student?.phone)}</b>
          </li>
          <li>
            <IconMail size={16} />
            <span>Email</span>
            <b>{me?.email || student?.email || "—"}</b>
          </li>
          <li>
            <IconBuilding size={16} />
            <span>{tr("Центр")}</span>
            <b>{centerName}</b>
          </li>
          <li>
            <IconFamily size={16} />
            <span>{tr("Родитель")}</span>
            <b>{primary ? phone(primary.phone) : "—"}</b>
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
        ) : tab === "personal" ? (
          <PersonalForm key={me.id + (me.first_name || "") + (me.email || "")} me={me} student={student} onSaved={savedUser} toast={showToast} />
        ) : tab === "security" ? (
          <SecurityForm toast={showToast} />
        ) : tab === "centers" ? (
          <CentersList session={session} />
        ) : (
          <FamilyList guardians={profile.data.guardians} />
        )}
      </section>
      {toast}
    </div>
  );
}
