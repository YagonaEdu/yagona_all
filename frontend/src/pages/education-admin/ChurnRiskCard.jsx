import { useCallback, useEffect, useState } from "react";
import { activeLanguage, t } from "@/i18n";
import { api } from "@/services/api/client";
import { formatUzPhone } from "@/utils/format";
import { DemoBadge, IconSpark } from "./teachers_account/AICheckPage";
import { aiErrorMessage } from "./teachers_account/aiApi";
import "@/styles/ai-check.css";

/* «Ketish xavfi»: students who may leave, why, and the administrator's next step (AI). */

const LEVEL_KEY = { high: "ai.levelHigh", medium: "ai.levelMedium", low: "ai.levelLow" };
const PREVIEW = 5;

function IconPhone() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
    </svg>
  );
}

function IconArrow() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

function riskLanguage() {
  const lang = activeLanguage();
  return ["uz", "ru", "en"].includes(lang) ? lang : "uz";
}

function RiskRow({ row }) {
  const phone = row.phone ? String(row.phone).replace(/[^\d+]/g, "") : "";
  return (
    <li className={`aic-risk-row is-${row.level}`}>
      <div className={`aic-risk-level is-${row.level}`} title={t("ai.riskScore", { score: row.score })}>
        <strong>{row.score}</strong>
        <span>{t(LEVEL_KEY[row.level])}</span>
      </div>
      <div className="aic-risk-main">
        <div className="aic-risk-name">
          <strong>{row.name}</strong>
          {row.groups?.length ? <small>{row.groups.join(", ")}</small> : null}
        </div>
        <ul className="aic-risk-reasons">
          {row.reasons.slice(0, 3).map((reason) => (
            <li key={reason.code} className={`is-${reason.code}`}>
              {reason.text}
            </li>
          ))}
        </ul>
        <p className="aic-risk-action">
          <IconArrow />
          <span>
            {row.action_source === "ai" ? <em>{t("ai.aiAction")}: </em> : null}
            {row.action}
          </span>
        </p>
      </div>
      {phone ? (
        <a className="aic-btn aic-btn-call" href={`tel:${phone}`} title={formatUzPhone(row.phone)}>
          <IconPhone />
          <span>{t("ai.call")}</span>
        </a>
      ) : (
        <span className="aic-risk-nophone">{t("ai.noPhone")}</span>
      )}
    </li>
  );
}

export default function ChurnRiskCard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);

  const load = useCallback((refresh = false) => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ language: riskLanguage(), limit: "30" });
    if (refresh) query.set("refresh", "1");
    api
      .get(`/ai/churn-risk?${query}`)
      .then(setData)
      .catch((err) => setError(aiErrorMessage(err) || t("ai.riskLoadError")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const atRisk = (data?.students || []).filter((row) => row.level !== "low");
  const shown = all ? atRisk : atRisk.slice(0, PREVIEW);

  return (
    <section className="rx-card aic-risk" aria-busy={loading}>
      <div className="aic-risk-head">
        <span className="aic-card-icon">
          <IconSpark />
        </span>
        <div className="aic-risk-title">
          <h2>
            {t("ai.riskTitle")} {data?.demo ? <DemoBadge /> : null}
          </h2>
          <p>{t("ai.riskSub")}</p>
        </div>
        {data ? (
          <div className="aic-risk-counts">
            <span className="is-high">
              {t("ai.levelHigh")} <b>{data.counts.high}</b>
            </span>
            <span className="is-medium">
              {t("ai.levelMedium")} <b>{data.counts.medium}</b>
            </span>
          </div>
        ) : null}
        <button type="button" className="aic-btn aic-btn-ghost" onClick={() => load(true)} disabled={loading}>
          {loading ? <span className="aic-spinner is-dark" aria-hidden="true" /> : null}
          {t("ai.recalc")}
        </button>
      </div>

      {error ? <p className="aic-risk-error">{error}</p> : null}
      {loading && !data ? <p className="aic-muted">{t("ai.riskLoading")}</p> : null}

      {data?.summary ? (
        <p className="aic-risk-summary">
          <IconSpark size={16} />
          <span>{data.summary}</span>
        </p>
      ) : null}

      {data && data.ai_available === false ? <p className="aic-muted">{t("ai.aiFallback")}</p> : null}

      {data && !atRisk.length ? <p className="aic-none">{t("ai.riskEmpty")}</p> : null}

      {shown.length ? (
        <ul className="aic-risk-list">
          {shown.map((row) => (
            <RiskRow key={row.id} row={row} />
          ))}
        </ul>
      ) : null}

      {atRisk.length > PREVIEW ? (
        <button type="button" className="aic-risk-more" onClick={() => setAll((value) => !value)}>
          {all ? t("ai.showLess") : t("ai.showAll", { count: atRisk.length })}
        </button>
      ) : null}
    </section>
  );
}
