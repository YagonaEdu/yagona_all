import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Banner, Button, CloseButton, Field } from "@/components/ui";
import { formatBytes, formatDate, formatTime } from "@/utils/format";
import { activeLanguage, t } from "@/i18n";
import { submissionStatusLabel } from "./assignmentHelpers";
import { CheckResult, IconSpark } from "./AICheckPage";
import { AI_LANGUAGES, aiErrorMessage, createNotebookCheck, formatScore, reviewNotebookCheck } from "./aiApi";
import { safeHref } from "@/utils/safeUrl";

const IMAGE = /\.(jpe?g|png)$/i;
const AI_IMAGE = /\.(jpe?g|png|webp)$/i;

function aiFeedback(check) {
  const result = check?.result || {};
  return [result.summary, ...(result.next_steps || []).slice(0, 1)].filter(Boolean).join("\n");
}
const AUDIO = /\.(mp3|m4a|webm)$/i;

function FilePreview({ file }) {
  const name = file.original_name || "";
  return (
    <li className="ta-file">
      {IMAGE.test(name) ? (
        <a href={safeHref(file.download_url)} target="_blank" rel="noreferrer noopener" className="ta-file-image">
          <img src={safeHref(file.download_url)} alt={name} loading="lazy" />
        </a>
      ) : null}
      <div className="ta-file-row">
        <span className="ta-file-ext">{(name.split(".").pop() || "").toUpperCase()}</span>
        <a href={safeHref(file.download_url)} target="_blank" rel="noreferrer noopener">
          {name}
        </a>
        <span className="tg-muted">{formatBytes(file.size)}</span>
      </div>
      {AUDIO.test(name) ? <audio controls preload="metadata" src={safeHref(file.download_url)} /> : null}
    </li>
  );
}

export default function GradeSubmissionSheet({
  submission,
  assignment,
  studentName = "",
  onClose,
  onSave,
}) {
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [aiCheck, setAiCheck] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  const graded = assignment?.max_score != null;
  const reviewable = ["submitted", "late", "graded"].includes(submission?.status);
  const hasPhoto = (submission?.files || []).some((file) => AI_IMAGE.test(file.original_name || ""));

  useEffect(() => {
    if (!submission) return;
    setScore(submission.score != null ? String(submission.score) : "");
    setFeedback(submission.feedback || "");
    setError("");
    setAiCheck(null);
    setAiError("");
  }, [submission]);

  async function runAI() {
    setAiBusy(true);
    setAiError("");
    try {
      const lang = activeLanguage();
      const check = await createNotebookCheck({
        submission: submission.id,
        language: AI_LANGUAGES.includes(lang) ? lang : "uz",
      });
      setAiCheck(check);
      if (graded) setScore(formatScore(check.ai_score));
      setFeedback(aiFeedback(check));
    } catch (err) {
      setAiError(aiErrorMessage(err));
    } finally {
      setAiBusy(false);
    }
  }

  /* The sheet grades the homework itself; the AI check only records the teacher's final score. */
  function recordAIReview(returnWork) {
    if (!aiCheck || returnWork) return;
    const finalScore = graded ? Number(score) : Number(aiCheck.ai_score);
    reviewNotebookCheck(aiCheck.id, { finalScore, comment: feedback, applyToHomework: false }).catch(() => {
      /* best effort: the grade itself is already saved */
    });
  }

  async function save({ goNext = false, returnWork = false } = {}) {
    setError("");
    if (returnWork && !feedback.trim()) {
      setError(t("tAsg.gReturnNeedsComment"));
      return;
    }
    if (!returnWork && graded) {
      const value = Number(score);
      if (score === "" || !Number.isInteger(value) || value < 0 || value > assignment.max_score) {
        setError(t("tAsg.gScoreRange", { max: assignment.max_score }));
        return;
      }
    }
    setSaving(true);
    try {
      await onSave(
        { score: graded && !returnWork ? Number(score) : null, feedback },
        { goNext, returnWork },
      );
      recordAIReview(returnWork);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!submission) return undefined;
    function onKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && reviewable) {
        event.preventDefault();
        save({ goNext: true });
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!submission) return null;

  return createPortal(
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer teacher-drawer teacher-drawer-wide ta-grade-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t("tAsg.gDialog", { name: studentName })}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ta-grade-head">
          <div>
            <h2>{studentName || t("tAsg.gStudent")}</h2>
            <p className="tg-muted">{assignment?.title}</p>
            {submission.submitted_at ? (
              <p className="tg-muted">
                {t("tAsg.gHandedAt", {
                  date: formatDate(submission.submitted_at),
                  time: formatTime(submission.submitted_at),
                })}
                {" · "}
                {submissionStatusLabel(submission.status)}
                {submission.attempt > 1 ? t("tAsg.gAttempt", { count: submission.attempt }) : ""}
              </p>
            ) : null}
          </div>
          <CloseButton onClick={onClose} />
        </header>

        <div className="ta-grade-layout">
          <section className="ta-grade-work">
            <h3>{t("tAsg.gWork")}</h3>
            {submission.text ? (
              <div className="ta-grade-answer">{submission.text}</div>
            ) : (
              <p className="tg-muted">{t("tAsg.gNoText")}</p>
            )}
            {submission.link ? (
              <p>
                <a href={safeHref(submission.link)} target="_blank" rel="noreferrer noopener">
                  {submission.link}
                </a>
              </p>
            ) : null}
            {submission.files?.length ? (
              <ul className="ta-files">
                {submission.files.map((file) => (
                  <FilePreview key={file.id} file={file} />
                ))}
              </ul>
            ) : null}
          </section>

          <section className="ta-grade-panel">
            {error ? <Banner>{error}</Banner> : null}
            {submission.status === "returned" ? (
              <Banner tone="warn">{t("tAsg.gReturned")}</Banner>
            ) : null}
            {reviewable ? (
              <div className="aic-hw">
                <div className="aic-hw-head">
                  <p>{hasPhoto ? (aiCheck ? t("ai.hwApplied") : t("ai.hwHint")) : t("ai.hwNoPhoto")}</p>
                  <button
                    type="button"
                    className="aic-btn aic-btn-primary"
                    onClick={runAI}
                    disabled={!hasPhoto || aiBusy}
                  >
                    {aiBusy ? <span className="aic-spinner" aria-hidden="true" /> : <IconSpark />}
                    {aiBusy ? t("ai.checking") : t("ai.hwButton")}
                  </button>
                </div>
                {aiError ? <Banner>{aiError}</Banner> : null}
                {aiCheck ? <CheckResult check={aiCheck} compact /> : null}
              </div>
            ) : null}
            {graded ? (
              <Field label={t("tAsg.gScore", { max: assignment.max_score })}>
                <input
                  type="number"
                  min="0"
                  max={assignment.max_score}
                  step="1"
                  value={score}
                  disabled={!reviewable}
                  onChange={(e) => setScore(e.target.value)}
                />
              </Field>
            ) : (
              <p className="tg-muted">{t("tAsg.gNoScoreHint")}</p>
            )}
            <Field label={t("tAsg.gComment")}>
              <textarea
                rows={5}
                value={feedback}
                disabled={!reviewable}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder={t("tAsg.gCommentPlaceholder")}
              />
            </Field>
            {reviewable ? (
              <div className="ta-grade-actions">
                <Button onClick={() => save({ goNext: true })} disabled={saving}>
                  {t(graded ? "tAsg.gGradeNext" : "tAsg.gAcceptNext")}
                </Button>
                <Button variant="ghost" onClick={() => save()} disabled={saving}>
                  {t(graded ? "tAsg.gGrade" : "tAsg.gAccept")}
                </Button>
                <Button variant="ghost" onClick={() => save({ returnWork: true, goNext: true })} disabled={saving}>
                  {t("tAsg.gReturn")}
                </Button>
              </div>
            ) : null}
            <p className="tg-muted ta-grade-hint">{t("tAsg.gHint")}</p>
          </section>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
