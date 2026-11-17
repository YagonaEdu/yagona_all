import { useState } from "react";
import { Banner } from "@/components/ui";
import { activeLanguage, t } from "@/i18n";
import { api } from "@/services/api/client";
import { DemoBadge, IconSpark } from "./AICheckPage";
import { aiErrorMessage } from "./aiApi";
import "@/styles/ai-check.css";

/* «AI hisobot»: a weekly report about the student for the parents, sent to Telegram. */

const MAX = 600;

function reportLanguage() {
  const lang = activeLanguage();
  return ["uz", "ru", "en"].includes(lang) ? lang : "uz";
}

function recipientsLine(recipients) {
  if (!recipients?.length) return "";
  const parents = recipients.filter((item) => item.kind === "parent").map((item) => item.name);
  return t("ai.reportTo", { names: parents.length ? parents.join(", ") : t("ai.reportToStudent") });
}

export default function ParentReportPanel({ studentId }) {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(null);

  async function write() {
    setOpen(true);
    setBusy(true);
    setError("");
    setSent(null);
    try {
      const data = await api.post("/ai/parent-reports/preview", {
        student: studentId,
        language: reportLanguage(),
      });
      setReport(data);
      setText(data.text || "");
    } catch (err) {
      setError(aiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setSending(true);
    setError("");
    try {
      const data = await api.post("/ai/parent-reports/send", {
        student: studentId,
        language: report?.language || reportLanguage(),
        text: text.trim(),
      });
      setSent(data);
    } catch (err) {
      setError(aiErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  if (!studentId) return null;

  if (!open) {
    return (
      <div className="aic-report">
        <button type="button" className="aic-btn aic-btn-primary" onClick={write}>
          <IconSpark />
          {t("ai.reportButton")}
        </button>
      </div>
    );
  }

  const canSend = Boolean(report?.recipients?.length) && text.trim().length > 0 && !sent;

  return (
    <section className="aic-report is-open" aria-busy={busy}>
      <div className="aic-report-head">
        <span className="aic-card-icon">
          <IconSpark />
        </span>
        <div>
          <h4>
            {t("ai.reportTitle")} {report?.demo ? <DemoBadge /> : null}
          </h4>
          <p>{t("ai.reportHint")}</p>
        </div>
      </div>

      {error ? <Banner>{error}</Banner> : null}

      {busy ? (
        <p className="aic-report-writing">
          <span className="aic-spinner is-dark" aria-hidden="true" />
          {t("ai.reportWriting")}
        </p>
      ) : report ? (
        <>
          <label className="aic-field">
            <textarea
              rows={7}
              value={text}
              maxLength={MAX}
              disabled={Boolean(sent)}
              onChange={(event) => setText(event.target.value)}
            />
            <small>{t("ai.reportChars", { count: text.length })}</small>
          </label>
          {report.recipients?.length ? (
            <p className="aic-report-to">{recipientsLine(report.recipients)}</p>
          ) : (
            <p className="aic-report-warn">{t("ai.reportNoContact")}</p>
          )}
          {sent ? (
            <p className={sent.queued_only ? "aic-report-warn" : "aic-none"}>
              {sent.queued_only ? t("ai.reportQueued") : t("ai.reportSent", { count: sent.sent })}
            </p>
          ) : null}
          <div className="aic-report-actions">
            <button type="button" className="aic-btn aic-btn-confirm" onClick={send} disabled={!canSend || sending}>
              {sending ? <span className="aic-spinner" aria-hidden="true" /> : null}
              {t("ai.reportSend")}
            </button>
            <button type="button" className="aic-btn aic-btn-ghost" onClick={write} disabled={busy || sending}>
              {t("ai.reportRegenerate")}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
