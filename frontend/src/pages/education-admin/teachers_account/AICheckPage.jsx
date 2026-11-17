import { useCallback, useEffect, useRef, useState } from "react";
import { Banner } from "@/components/ui";
import { activeLanguage, t } from "@/i18n";
import { fetchAll } from "@/services/api/paginate";
import { formatDate, formatTime } from "@/utils/format";
import {
  AI_LANGUAGES,
  aiErrorMessage,
  createNotebookCheck,
  formatScore,
  getAIStatus,
  isSupportedImage,
  listNotebookChecks,
  prepareImage,
  reviewNotebookCheck,
} from "./aiApi";
import HomeworkGenerator from "./HomeworkGenerator";
import "@/styles/ai-check.css";

const STEPS = ["ai.step1", "ai.step2", "ai.step3", "ai.step4"];
const LANG_LABEL = { uz: "O‘zbekcha", ru: "Русский", en: "English" };

export function IconSpark({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z" />
      <path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </svg>
  );
}

function IconCamera() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10.5H4z" />
      <circle cx="12" cy="13.5" r="3.4" />
    </svg>
  );
}

function IconUpload() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9" />
      <path d="M4.5 14.5v4a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-4" />
    </svg>
  );
}

function IconCheckSmall() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.2 4.2L19 7" />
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

function IconWarn() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4 2.8 19.5h18.4z" />
      <path d="M12 10v4.2M12 17.2v.1" />
    </svg>
  );
}

export function DemoBadge() {
  return (
    <span className="aic-demo" title={t("ai.demoHint")}>
      {t("ai.demo")}
    </span>
  );
}

/* ---------- photo column ------------------------------------------------------------------ */

function PhotoPanel({ photoUrl, busy, step, onFile, hasResult }) {
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  function pick(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) onFile(file);
  }

  function drop(event) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  }

  const inputs = (
    <>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
    </>
  );

  if (!photoUrl) {
    if (hasResult) {
      return (
        <div className="aic-photo aic-photo-empty">
          <span className="aic-photo-empty-icon">
            <IconCamera />
          </span>
          <p>{t("ai.photoNotKept")}</p>
        </div>
      );
    }
    return (
      <div
        className={`aic-drop${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        {inputs}
        <span className="aic-drop-icon">
          <IconUpload />
        </span>
        <strong>{t("ai.dropTitle")}</strong>
        <p>{t("ai.dropHint")}</p>
        <div className="aic-drop-actions">
          <button type="button" className="aic-btn aic-btn-primary" onClick={() => fileRef.current?.click()}>
            {t("ai.pickFile")}
          </button>
          <button type="button" className="aic-btn aic-btn-ghost" onClick={() => cameraRef.current?.click()}>
            <IconCamera />
            {t("ai.takePhoto")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`aic-photo${busy ? " is-busy" : ""}`}>
      {inputs}
      <img src={photoUrl} alt={t("ai.dropTitle")} />
      {busy ? (
        <div className="aic-scan" role="status" aria-live="polite">
          <span className="aic-scan-line" aria-hidden="true" />
          <div className="aic-scan-card">
            <span className="aic-scan-spark">
              <IconSpark size={20} />
            </span>
            <div>
              <strong>{t("ai.checking")}</strong>
              <span key={step} className="aic-scan-step">
                {t(STEPS[step % STEPS.length])}
              </span>
            </div>
          </div>
        </div>
      ) : !hasResult ? (
        <button type="button" className="aic-photo-replace" onClick={() => fileRef.current?.click()}>
          {t("ai.replacePhoto")}
        </button>
      ) : null}
    </div>
  );
}

/* ---------- form ------------------------------------------------------------------------- */

function CheckForm({ form, setForm, students, groups, busy, error, onRun, ready }) {
  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));
  return (
    <form
      className="aic-card aic-form"
      onSubmit={(event) => {
        event.preventDefault();
        onRun();
      }}
    >
      <div className="aic-card-head">
        <span className="aic-card-icon">
          <IconSpark />
        </span>
        <h2>{t("ai.newCheck")}</h2>
      </div>
      {error ? <Banner>{error}</Banner> : null}
      <label className="aic-field">
        <span>{t("ai.task")}</span>
        <textarea rows={3} value={form.task} onChange={set("task")} placeholder={t("ai.taskPlaceholder")} maxLength={4000} />
      </label>
      <label className="aic-field">
        <span>
          {t("ai.answerKey")} <em>· {t("ai.optional")}</em>
        </span>
        <input value={form.answerKey} onChange={set("answerKey")} placeholder={t("ai.answerPlaceholder")} maxLength={2000} />
      </label>
      <div className="aic-row">
        <label className="aic-field aic-field-score">
          <span>{t("ai.maxScore")}</span>
          <input type="number" min="1" max="100" step="0.5" value={form.maxScore} onChange={set("maxScore")} />
        </label>
        <div className="aic-field">
          <span>{t("ai.language")}</span>
          <div className="aic-seg" role="radiogroup" aria-label={t("ai.language")}>
            {AI_LANGUAGES.map((code) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={form.language === code}
                className={form.language === code ? "is-on" : ""}
                onClick={() => setForm((prev) => ({ ...prev, language: code }))}
                title={LANG_LABEL[code]}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className="aic-field">
        <span>{t("ai.student")}</span>
        <select value={form.student} onChange={set("student")}>
          <option value="">{t("ai.noStudent")}</option>
          {students.map((student) => (
            <option key={student.id} value={student.id}>
              {student.full_name}
            </option>
          ))}
        </select>
        <small>{t("ai.studentHint")}</small>
      </label>
      {groups.length ? (
        <label className="aic-field">
          <span>{t("ai.checkGroup")}</span>
          <select value={form.group} onChange={set("group")}>
            <option value="">{t("ai.checkGroupAny")}</option>
            {groups.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          <small>{t("ai.checkGroupHint")}</small>
        </label>
      ) : null}
      <button type="submit" className="aic-btn aic-btn-primary aic-btn-lg" disabled={busy || !ready}>
        {busy ? <span className="aic-spinner" aria-hidden="true" /> : <IconSpark />}
        {busy ? t("ai.checking") : t("ai.run")}
      </button>
    </form>
  );
}

/* ---------- result ----------------------------------------------------------------------- */

export function CheckResult({ check, onReviewed, onAnother, onGenerate, compact = false }) {
  const result = check.result || {};
  const step = check.homework_submission ? 1 : 0.5;
  const reviewed = check.final_score != null;
  const [score, setScore] = useState(formatScore(check.final_score ?? check.ai_score));
  const [comment, setComment] = useState(check.teacher_comment || "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const confidence = Math.round(Number(result.confidence || 0) * 100);
  const verdict = result.verdict || "partial";

  useEffect(() => {
    setScore(formatScore(check.final_score ?? check.ai_score));
    setComment(check.teacher_comment || "");
    setError("");
  }, [check.id, check.final_score, check.ai_score, check.teacher_comment]);

  async function confirm() {
    const value = Number(String(score).replace(",", "."));
    const max = Number(check.max_score);
    if (score === "" || Number.isNaN(value) || value < 0 || value > max || Math.round(value / step) * step !== value) {
      setError(t("ai.scoreRange", { max: formatScore(max), step }));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await reviewNotebookCheck(check.id, { finalScore: value, comment });
      onReviewed?.(saved);
    } catch (err) {
      setError(aiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`aic-result${compact ? " is-compact" : ""}`}>
      <div className={`aic-score is-${verdict}`}>
        <div className="aic-score-main">
          <span className="aic-score-label">{t("ai.suggestion")}</span>
          <strong className="aic-score-value">
            {formatScore(check.ai_score)}
            <span> / {formatScore(check.max_score)}</span>
          </strong>
        </div>
        <div className="aic-score-meta">
          <div className="aic-score-tags">
            <span className={`aic-verdict is-${verdict}`}>{t(`ai.verdict_${verdict}`)}</span>
            {check.is_demo ? <DemoBadge /> : null}
            {check.topic ? <span className="aic-topic">{check.topic}</span> : null}
          </div>
          <div className="aic-conf">
            <span className="aic-conf-bar">
              <span style={{ width: `${confidence}%` }} />
            </span>
            <small>{t("ai.confidence", { value: confidence })}</small>
          </div>
        </div>
      </div>

      {check.needs_teacher_review ? (
        <div className="aic-warn" role="alert">
          <IconWarn />
          <div>
            <strong>{t("ai.reviewWarn")}</strong>
            <p>{t("ai.reviewWarnText")}</p>
          </div>
        </div>
      ) : null}

      {result.summary ? (
        <section className="aic-block">
          <h3>{t("ai.summary")}</h3>
          <p className="aic-summary">{result.summary}</p>
        </section>
      ) : null}

      <section className="aic-block">
        <h3>
          {t("ai.mistakes")}
          {result.mistakes?.length ? <span className="aic-count">{result.mistakes.length}</span> : null}
        </h3>
        {result.mistakes?.length ? (
          <ol className="aic-mistakes">
            {result.mistakes.map((item, index) => (
              <li key={`${index}-${item.where}`} className="aic-mistake">
                <div className="aic-mistake-head">
                  <span className="aic-mistake-n">{index + 1}</span>
                  {item.where ? <span className="aic-mistake-where">{item.where}</span> : null}
                  <span className="aic-chip">{t(`ai.type_${item.type || "other"}`)}</span>
                </div>
                <p className="aic-mistake-error">{item.error}</p>
                {item.fix ? (
                  <p className="aic-mistake-fix">
                    <IconArrow />
                    <span>
                      <em>{t("ai.fix")}:</em> {item.fix}
                    </span>
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="aic-none">
            <IconCheckSmall /> {t("ai.noMistakes")}
          </p>
        )}
      </section>

      {!compact && (result.strengths?.length || result.next_steps?.length) ? (
        <div className="aic-two">
          {result.strengths?.length ? (
            <section className="aic-block aic-strengths">
              <h3>{t("ai.strengths")}</h3>
              <ul>
                {result.strengths.map((item) => (
                  <li key={item}>
                    <IconCheckSmall />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {result.next_steps?.length ? (
            <section className="aic-block aic-next">
              <h3>{t("ai.nextSteps")}</h3>
              <ul>
                {result.next_steps.map((item) => (
                  <li key={item}>
                    <IconArrow />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {!compact && onGenerate && check.topic ? (
        <button type="button" className="aic-btn aic-btn-ghost aic-gen-from" onClick={() => onGenerate({ topic: check.topic, student: check.student || "" })}>
          <IconSpark />
          {t("ai.genFromCheck")}: {check.topic}
        </button>
      ) : null}

      {!compact && result.recognized_text ? (
        <details className="aic-recognized">
          <summary>{t("ai.recognized")}</summary>
          <pre>{result.recognized_text}</pre>
        </details>
      ) : null}

      {compact ? null : (
        <section className={`aic-review${reviewed ? " is-done" : ""}`}>
          {reviewed ? (
            <div className="aic-done">
              <span className="aic-done-icon">
                <IconCheckSmall />
              </span>
              <div>
                <strong>
                  {t("ai.confirmed")}: {formatScore(check.final_score)} / {formatScore(check.max_score)}
                </strong>
                {check.homework_submission ? <p>{t("ai.confirmedHw")}</p> : null}
              </div>
              {onAnother ? (
                <button type="button" className="aic-btn aic-btn-ghost" onClick={onAnother}>
                  {t("ai.another")}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {error ? <Banner>{error}</Banner> : null}
              <div className="aic-review-row">
                <label className="aic-field aic-field-final">
                  <span>{t("ai.finalScore")}</span>
                  <div className="aic-final-input">
                    <input
                      type="number"
                      min="0"
                      max={check.max_score}
                      step={step}
                      value={score}
                      onChange={(event) => setScore(event.target.value)}
                    />
                    <span>/ {formatScore(check.max_score)}</span>
                  </div>
                </label>
                <label className="aic-field aic-field-grow">
                  <span>{t("ai.comment")}</span>
                  <textarea
                    rows={2}
                    value={comment}
                    maxLength={2000}
                    onChange={(event) => setComment(event.target.value)}
                    placeholder={t("ai.commentPlaceholder")}
                  />
                </label>
              </div>
              <button type="button" className="aic-btn aic-btn-confirm aic-btn-lg" onClick={confirm} disabled={saving}>
                {saving ? <span className="aic-spinner" aria-hidden="true" /> : <IconCheckSmall />}
                {t("ai.confirm")}
              </button>
            </>
          )}
        </section>
      )}
    </div>
  );
}

/* ---------- history ---------------------------------------------------------------------- */

function History({ rows, error, activeId, onOpen }) {
  return (
    <section className="aic-card aic-history">
      <div className="aic-card-head">
        <h2>{t("ai.history")}</h2>
      </div>
      {error ? <Banner>{error}</Banner> : null}
      {!rows.length && !error ? <p className="aic-muted">{t("ai.historyEmpty")}</p> : null}
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <button type="button" className={`aic-hrow${row.id === activeId ? " is-active" : ""}`} onClick={() => onOpen(row)}>
              <span className={`aic-hdot is-${row.result?.verdict || "partial"}`} aria-hidden="true" />
              <span className="aic-hmain">
                <strong>{row.student_name || row.homework_title || t("ai.noStudent")}</strong>
                <small>
                  {[row.topic, `${formatDate(row.created_at)} ${formatTime(row.created_at)}`].filter(Boolean).join(" · ")}
                </small>
              </span>
              {row.is_demo ? <DemoBadge /> : null}
              <span className="aic-hscore">
                <small>{t("ai.aiShort")}</small>
                {formatScore(row.ai_score)}/{formatScore(row.max_score)}
              </span>
              {row.final_score != null ? (
                <span className="aic-hfinal">
                  <IconCheckSmall />
                  {formatScore(row.final_score)}
                </span>
              ) : (
                <span className="aic-hpending">{t("ai.pending")}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- page ------------------------------------------------------------------------- */

function emptyForm() {
  const lang = activeLanguage();
  return { task: "", answerKey: "", maxScore: "5", language: AI_LANGUAGES.includes(lang) ? lang : "uz", student: "", group: "" };
}

export default function AICheckPage() {
  const [status, setStatus] = useState(null);
  const [students, setStudents] = useState([]);
  const [groups, setGroups] = useState([]);
  const [studentGroups, setStudentGroups] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [file, setFile] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [check, setCheck] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState("");
  const [tab, setTab] = useState("check");
  const [preset, setPreset] = useState(null);

  const loadHistory = useCallback(() => {
    listNotebookChecks()
      .then((data) => {
        setHistory(data?.results || []);
        setHistoryError("");
      })
      .catch(() => setHistoryError(t("ai.loadError")));
  }, []);

  useEffect(() => {
    getAIStatus().then(setStatus).catch(() => setStatus(null));
    fetchAll("/students?page_size=100")
      .then((rows) => setStudents([...rows].sort((a, b) => a.full_name.localeCompare(b.full_name))))
      .catch(() => setStudents([]));
    fetchAll("/groups?page_size=100")
      .then((rows) => setGroups(rows.filter((row) => row.status !== "archived")))
      .catch(() => setGroups([]));
    loadHistory();
  }, [loadHistory]);

  // Only the chosen student's groups; one group is picked automatically.
  useEffect(() => {
    if (!form.student) {
      setStudentGroups(null);
      return;
    }
    fetchAll(`/enrollments?student=${form.student}&status=active&page_size=50`)
      .then((rows) => {
        const ids = rows.map((row) => String(row.group));
        setStudentGroups(ids);
        setForm((prev) => ({
          ...prev,
          group: ids.includes(prev.group) ? prev.group : ids.length === 1 ? ids[0] : "",
        }));
      })
      .catch(() => setStudentGroups(null));
  }, [form.student]);

  const groupOptions = studentGroups ? groups.filter((row) => studentGroups.includes(String(row.id))) : groups;

  useEffect(() => () => photoUrl && URL.revokeObjectURL(photoUrl), [photoUrl]);

  useEffect(() => {
    if (!busy) return undefined;
    const id = setInterval(() => setStep((value) => value + 1), 1700);
    return () => clearInterval(id);
  }, [busy]);

  function chooseFile(next) {
    if (!isSupportedImage(next)) {
      setError(t("ai.badFile"));
      return;
    }
    setError("");
    setCheck(null);
    setFile(next);
    setPhotoUrl(URL.createObjectURL(next));
  }

  async function run() {
    if (!file) {
      setError(t("ai.needPhoto"));
      return;
    }
    setBusy(true);
    setStep(0);
    setError("");
    try {
      const image = await prepareImage(file);
      const created = await createNotebookCheck({
        image,
        task: form.task.trim(),
        answerKey: form.answerKey.trim(),
        maxScore: form.maxScore,
        language: form.language,
        student: form.student,
        group: form.group,
      });
      setCheck(created);
      loadHistory();
    } catch (err) {
      setError(aiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setCheck(null);
    setFile(null);
    setPhotoUrl("");
    setError("");
    setForm((prev) => ({ ...emptyForm(), language: prev.language, maxScore: prev.maxScore, student: prev.student, group: prev.group }));
  }

  function openFromHistory(row) {
    setCheck(row);
    setFile(null);
    setPhotoUrl("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <div className="aic-page">
      {status?.demo ? (
        <div className="aic-demo-note">
          <DemoBadge />
          <span>{t("ai.demoHint")}</span>
        </div>
      ) : null}

      <div className="aic-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "check"} className={tab === "check" ? "is-on" : ""} onClick={() => setTab("check")}>
          {t("ai.tabCheck")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "generate"} className={tab === "generate" ? "is-on" : ""} onClick={() => setTab("generate")}>
          <IconSpark size={16} />
          {t("ai.tabGenerate")}
        </button>
      </div>

      {tab === "generate" ? <HomeworkGenerator preset={preset} /> : null}

      <div className={`aic-grid${check ? " has-result" : ""}`} hidden={tab !== "check"}>
        <div className="aic-photo-col">
          <PhotoPanel photoUrl={photoUrl} busy={busy} step={step} onFile={chooseFile} hasResult={Boolean(check)} />
          {photoUrl || check ? <p className="aic-privacy">{t("ai.photoNotKept")}</p> : null}
        </div>
        <div className="aic-side">
          {check ? (
            <div className="aic-card">
              <CheckResult
                check={check}
                onReviewed={(saved) => {
                  setCheck(saved);
                  loadHistory();
                }}
                onAnother={reset}
                onGenerate={(next) => {
                  setPreset({ ...next, at: Date.now() });
                  setTab("generate");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          ) : (
            <CheckForm
              form={form}
              setForm={setForm}
              students={students}
              groups={groupOptions}
              busy={busy}
              error={error}
              onRun={run}
              ready={Boolean(file)}
            />
          )}
        </div>
      </div>

      {tab === "check" ? (
        <History rows={history} error={historyError} activeId={check?.id} onOpen={openFromHistory} />
      ) : null}
    </div>
  );
}
