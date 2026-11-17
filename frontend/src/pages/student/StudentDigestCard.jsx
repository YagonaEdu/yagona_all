import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { activeLanguage } from "@/i18n";
import { tr } from "@/i18n/studentText";
import { api } from "@/services/api/client";
import "@/styles/ai-check.css";

/* «Haftalik AI-reja»: what the student should review and do this week, with links. */

const LINKS = {
  homework: "/student/homework",
  vocab: "/student/vocab/practice",
  exam: "/student/vocab",
  math: "/student/math",
  schedule: "/student/schedule",
};

function IconSpark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z" />
      <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

function lang() {
  const value = activeLanguage();
  return ["uz", "ru", "en"].includes(value) ? value : "uz";
}

export default function StudentDigestCard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback((refresh = false) => {
    setLoading(true);
    setError(false);
    const query = new URLSearchParams({ language: lang() });
    if (refresh) query.set("refresh", "1");
    api
      .get(`/ai/digest/student?${query}`)
      .then(setData)
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <section className="sx-card aic-digest" aria-busy={loading}>
      <div className="aic-risk-head">
        <span className="aic-card-icon">
          <IconSpark />
        </span>
        <div className="aic-risk-title">
          <h2>
            {tr("AI-план на неделю")} {data?.demo ? <span className="aic-demo">Demo</span> : null}
          </h2>
          <p>{tr("Что повторить и сделать на этой неделе")}</p>
        </div>
        <button type="button" className="aic-btn aic-btn-ghost" onClick={() => load(true)} disabled={loading}>
          {loading ? <span className="aic-spinner is-dark" aria-hidden="true" /> : null}
          {tr("Обновить")}
        </button>
      </div>

      {error ? <p className="aic-risk-error">{tr("Не удалось составить план.")}</p> : null}
      {loading && !data ? <p className="aic-muted">{tr("AI составляет план…")}</p> : null}

      {data ? (
        <>
          <p className="aic-summary">{data.greeting}</p>
          <ol className="aic-plan">
            {data.steps.map((step, index) => (
              <li key={`${index}-${step.title}`}>
                <Link to={LINKS[step.link] || LINKS.vocab}>
                  <span className="aic-plan-n">{index + 1}</span>
                  <span>
                    <strong>{step.title}</strong>
                    {step.detail ? <small>{step.detail}</small> : null}
                  </span>
                  <span className="aic-plan-go">{tr("Открыть")} →</span>
                </Link>
              </li>
            ))}
          </ol>
          {data.motivation ? <p className="aic-motivation">{data.motivation}</p> : null}
        </>
      ) : null}
    </section>
  );
}
