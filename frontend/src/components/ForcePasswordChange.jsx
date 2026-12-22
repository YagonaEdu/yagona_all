import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { getSession, setSession } from "@/services/api/client";
import { logout as doLogout } from "@/services/auth";
import { changeMyPassword } from "@/services/student";
import "@/styles/login.css";

/*
 * Full-screen gate shown while session.user.must_change_password is true (temporary password
 * issued by the centre). On success the flag is cleared in the session and the app carries on.
 * `onLogout` is optional; without it the session is cleared and the page returns to /login.
 */
export default function ForcePasswordChange({ onLogout }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (form.next.length < 8) return setError(t("login.fpTooShort"));
    if (form.next !== form.confirm) return setError(t("login.fpMismatch"));
    if (form.next === form.current) return setError(t("login.fpSame"));
    setBusy(true);
    try {
      await changeMyPassword(form.current, form.next);
      const user = getSession().user;
      setSession({ user: { ...(user || {}), must_change_password: false } });
    } catch (err) {
      setError(err?.message || t("login.fpFailed"));
      setBusy(false);
    }
  }

  async function leave() {
    if (onLogout) return onLogout();
    try {
      await doLogout();
    } finally {
      window.location.replace("/login");
    }
  }

  const fields = [
    ["current", "login.fpCurrent", "current-password"],
    ["next", "login.fpNew", "new-password"],
    ["confirm", "login.fpRepeat", "new-password"],
  ];

  return (
    <main
      className="lg-screen"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", placeItems: "center", padding: 24 }}
    >
      <section
        className="lg-panel"
        style={{
          width: "100%",
          maxWidth: 440,
          padding: 32,
          background: "#fff",
          border: "1px solid var(--lg-line)",
          borderRadius: 20,
          boxShadow: "0 12px 40px rgba(20, 39, 94, 0.08)",
        }}
      >
        <h1 className="lg-title lg-title-sm">{t("login.fpTitle")}</h1>
        <p className="lg-lead">{t("login.fpLead")}</p>
        <form className="lg-form" onSubmit={submit} noValidate>
          {fields.map(([key, label, autoComplete]) => (
            <div className="lg-field" key={key}>
              <label htmlFor={`fp-${key}`}>{t(label)}</label>
              <div className={`lg-input${error && key === "confirm" ? " has-error" : ""}`}>
                <input
                  id={`fp-${key}`}
                  type="password"
                  value={form[key]}
                  onChange={update(key)}
                  autoComplete={autoComplete}
                  disabled={busy}
                  autoFocus={key === "current"}
                />
              </div>
            </div>
          ))}
          {error ? (
            <p className="lg-field-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="lg-submit" disabled={busy || !form.current || !form.next || !form.confirm}>
            {busy ? t("login.fpSaving") : t("login.fpSubmit")}
          </button>
        </form>
        <p style={{ margin: "18px 0 0", textAlign: "center" }}>
          <button
            type="button"
            className="lg-link"
            onClick={leave}
            style={{ border: 0, background: "none", cursor: "pointer", color: "var(--lg-blue)", fontSize: 14 }}
          >
            {t("login.fpLogout")}
          </button>
        </p>
      </section>
    </main>
  );
}
