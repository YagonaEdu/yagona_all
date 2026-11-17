import { useCallback, useState } from "react";
import { Outlet } from "react-router-dom";
import BrandSplash from "@/components/BrandSplash";
import { MARK_SRC } from "@/components/brand";
import { useI18n } from "@/i18n/useI18n";
import "@/styles/login.css";

/* Figma «00 · Вход»: navy brand panel with girih and arches, form on the right. */
const FEATURES = [
  { icon: "/login/ic-layers.svg", title: "login.featureCentersTitle", text: "login.featureCentersText" },
  { icon: "/login/ic-shield.svg", title: "login.featureRolesTitle", text: "login.featureRolesText" },
  { icon: "/login/ic-lock.svg", title: "login.featureSecureTitle", text: "login.featureSecureText" },
];

/* Decorative product preview on the brand panel (aria-hidden): Yagona AI chat,
   attendance ring and the AI notebook check. */
function BrandShowcase({ t }) {
  return (
    <div className="lg-show" aria-hidden="true">
      <div className="lg-glass lg-show-chat">
        <div className="lg-show-head">
          <span className="lg-show-spark">✦</span>
          <strong>Yagona AI</strong>
          <span className="lg-show-live" />
        </div>
        <p className="lg-bubble is-me">2x + 3 = 11 — x?</p>
        <p className="lg-bubble is-ai">
          2x = 11 − 3 = 8 → <b>x = 4</b>
        </p>
        <span className="lg-show-tag">{t("login.showLab")}</span>
      </div>
      <div className="lg-glass lg-show-ring">
        <svg viewBox="0 0 44 44" width="56" height="56">
          <circle cx="22" cy="22" r="18" className="lg-ring-bg" />
          <circle cx="22" cy="22" r="18" className="lg-ring-fg" />
        </svg>
        <span>
          <strong>92%</strong>
          <small>{t("login.showAttendance")}</small>
        </span>
      </div>
      <div className="lg-glass lg-show-chip">
        <span className="lg-show-check">✓</span>
        {t("login.showCheck")}
      </div>
    </div>
  );
}

export default function AuthLayout() {
  const { t } = useI18n();
  const [ready, setReady] = useState(() => {
    try {
      return sessionStorage.getItem("yagona-splash-done") === "1";
    } catch {
      return false;
    }
  });
  /* null = default hero; the centre picker passes its own texts. */
  const [customHero, setHero] = useState(null);
  const hero = customHero || { title: t("login.heroTitle"), lead: t("login.heroLead") };
  const finishSplash = useCallback(() => {
    try {
      sessionStorage.setItem("yagona-splash-done", "1");
    } catch {
      /* ignore */
    }
    setReady(true);
  }, []);

  return (
    <div className={`lg-screen${ready ? " is-ready" : " is-booting"}`}>
      {!ready ? <BrandSplash onDone={finishSplash} /> : null}

      <aside className="lg-brand">
        <img className="lg-pattern" src="/login/girih.svg" alt="" aria-hidden="true" />
        <img className="lg-arch lg-arch-outer" src="/login/arch-outer.svg" width="420" height="560" alt="" aria-hidden="true" />
        <img className="lg-arch lg-arch-inner" src="/login/arch-inner.svg" width="300" height="420" alt="" aria-hidden="true" />

        <div className="lg-brand-inner">
          <div className="lg-logo">
            <span className="lg-logo-badge" aria-hidden="true">
              <img src={MARK_SRC} width="40" height="40" alt="" draggable="false" />
            </span>
            <span>
              <strong>Yagona</strong>
              <small>{t("login.tagline")}</small>
            </span>
          </div>

          <BrandShowcase t={t} />

          <div className="lg-hero">
            <span className="lg-eyebrow">✦ {t("login.eyebrow")}</span>
            <h1>{hero.title}</h1>
            <p>{hero.lead}</p>
            <ul className="lg-features">
              {FEATURES.map((item) => (
                <li key={item.icon}>
                  <span className="lg-feature-icon">
                    <img src={item.icon} width="22" height="22" alt="" />
                  </span>
                  <span>
                    <strong>{t(item.title)}</strong>
                    <small>{t(item.text)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <p className="lg-brand-copy">© {new Date().getFullYear()} Yagona App · yagona.app</p>
        </div>
      </aside>

      <main className="lg-panel">
        <Outlet context={{ setHero }} />
      </main>
    </div>
  );
}
