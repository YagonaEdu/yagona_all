import { useCallback, useEffect, useState } from "react";
import { activeLanguage, t } from "@/i18n";
import { api } from "@/services/api/client";
import { money } from "@/utils/format";
import { DemoBadge, IconSpark } from "./teachers_account/AICheckPage";
import { aiErrorMessage } from "./teachers_account/aiApi";
import "@/styles/ai-check.css";

/* «Haftalik AI-dayjest»: the centre's week against the previous one, with 3 insights and 3 actions. */

function lang() {
  const value = activeLanguage();
  return ["uz", "ru", "en"].includes(value) ? value : "uz";
}

/* points: the values are already percentages, so show the difference in percentage points. */
function Delta({ now, prev, points = false }) {
  if (now == null || prev == null || (!points && Number(prev) === 0)) return null;
  const diff = Number(now) - Number(prev);
  const change = points ? Math.round(diff) : Math.round((diff / Math.abs(Number(prev))) * 100);
  if (!change) return null;
  const unit = points ? "" : "%";
  return <b className={change > 0 ? "is-up" : "is-down"}>{change > 0 ? `▲ ${change}${unit}` : `▼ ${Math.abs(change)}${unit}`}</b>;
}

function Kpi({ label, value, now, prev, prevLabel, points = false }) {
  return (
    <div className="aic-digest-kpi">
      <span>{label}</span>
      <strong>
        {value}
        <Delta now={now} prev={prev} points={points} />
      </strong>
      <small>{t("ai.kpiPrev", { value: prevLabel })}</small>
    </div>
  );
}

export default function OwnerDigestCard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback((refresh = false) => {
    setLoading(true);
    setError("");
    const query = new URLSearchParams({ language: lang() });
    if (refresh) query.set("refresh", "1");
    api
      .get(`/ai/digest/owner?${query}`)
      .then(setData)
      .catch((err) => setError(aiErrorMessage(err) || t("ai.digestError")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const facts = data?.facts;
  const currency = facts?.currency || "UZS";
  const pct = (value) => (value == null ? "—" : `${value}%`);

  return (
    <section className="rx-card aic-digest" aria-busy={loading}>
      <div className="aic-risk-head">
        <span className="aic-card-icon">
          <IconSpark />
        </span>
        <div className="aic-risk-title">
          <h2>
            {t("ai.digestTitle")} {data?.demo ? <DemoBadge /> : null}
          </h2>
          <p>{t("ai.digestSub")}</p>
        </div>
        <button type="button" className="aic-btn aic-btn-ghost" onClick={() => load(true)} disabled={loading}>
          {loading ? <span className="aic-spinner is-dark" aria-hidden="true" /> : null}
          {t("ai.recalc")}
        </button>
      </div>

      {error ? <p className="aic-risk-error">{error}</p> : null}
      {loading && !data ? <p className="aic-muted">{t("ai.digestLoading")}</p> : null}

      {data ? (
        <>
          <p className="aic-digest-headline">{data.headline}</p>
          {facts ? (
            <div className="aic-digest-kpis">
              <Kpi
                label={t("ai.kpiPayments")}
                value={money(facts.payments, currency)}
                now={facts.payments}
                prev={facts.payments_prev}
                prevLabel={money(facts.payments_prev, currency)}
              />
              <Kpi
                label={t("ai.kpiAttendance")}
                value={pct(facts.attendance_pct)}
                now={facts.attendance_pct}
                prev={facts.attendance_pct_prev}
                prevLabel={pct(facts.attendance_pct_prev)}
                points
              />
              <Kpi
                label={t("ai.kpiNew")}
                value={facts.new_students}
                now={facts.new_students}
                prev={facts.new_students_prev}
                prevLabel={facts.new_students_prev}
              />
              <Kpi
                label={t("ai.kpiLeads")}
                value={facts.new_leads}
                now={facts.new_leads}
                prev={facts.new_leads_prev}
                prevLabel={facts.new_leads_prev}
              />
            </div>
          ) : null}
          <div className="aic-digest-cols">
            <section>
              <h3 className="aic-block-title">{t("ai.digestInsights")}</h3>
              <ul>
                {data.insights.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
            <section className="is-actions">
              <h3 className="aic-block-title">{t("ai.digestActions")}</h3>
              <ul>
                {data.actions.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          </div>
          {data.ai_available === false ? <p className="aic-muted">{t("ai.aiFallback")}</p> : null}
        </>
      ) : null}
    </section>
  );
}
