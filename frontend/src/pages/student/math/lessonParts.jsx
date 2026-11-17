/* Lesson page pieces: theory blocks, answer inputs, practice cards and the quiz. */
import { useRef, useState } from "react";
import { t } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import { Badge, FxEmpty, FxRing } from "../fx";
import { IconCheck } from "../icons";
import { IconBulb, IconMath, IconTrophy, IconX } from "./mathIcons";
import { checkMathExercise, listMathQuizAttempts, submitMathQuiz } from "./mathApi";
import MathText, { MathFormula } from "./MathText";

/* ---------- theory ---------- */

const BLOCK_KINDS = ["theory", "formula", "example", "note"];
const BLOCK_LABEL = {
  formula: "math.blockFormula",
  example: "math.blockExample",
  note: "math.blockNote",
};

const ANSWER_STEP = /^\s*\**\s*(ответ|javob|answer)\s*\**\s*[:.—-]\s*/i;
const EXAMPLE_TITLE = /^\s*(пример|misol|example)\s*(\d+)?\s*[.:)—-]?\s*/i;

function Steps({ steps }) {
  if (!steps?.length) return null;
  const last = steps[steps.length - 1];
  const hasAnswer = steps.length > 1 && ANSWER_STEP.test(last);
  const list = hasAnswer ? steps.slice(0, -1) : steps;
  return (
    <>
      <ol className="mx-steps">
        {list.map((step, index) => (
          <li key={index}>
            <span className="mx-step-num" aria-hidden="true">
              {index + 1}
            </span>
            <MathText text={step} />
          </li>
        ))}
      </ol>
      {hasAnswer ? (
        <div className="mx-answer-box">
          <span className="mx-answer-icon" aria-hidden="true">
            <IconCheck size={16} />
          </span>
          <span className="mx-answer-label">{t("math.answer")}</span>
          <MathText text={last.replace(ANSWER_STEP, "")} className="mx-answer-value" />
        </div>
      ) : null}
    </>
  );
}

/** «Пример 1. Решите $x^2-5x+6=0$» → badge «Пример 1» + the task rendered as maths. */
function ExampleBlock({ block }) {
  const title = String(block.title || "");
  const match = title.match(EXAMPLE_TITLE);
  const badge = match ? `${t("math.blockExample")}${match[2] ? ` ${match[2]}` : ""}` : t("math.blockExample");
  const task = match ? title.slice(match[0].length) : title;
  return (
    <section className="mx-block is-example">
      <div className="mx-example-head">
        <span className="mx-example-badge">{badge}</span>
      </div>
      {task ? <MathText text={task} className="mx-example-task" /> : null}
      {block.body ? <MathText text={block.body} /> : null}
      <Steps steps={block.steps} />
    </section>
  );
}

export function TheoryBlock({ block }) {
  const kind = BLOCK_KINDS.includes(block.kind) ? block.kind : "theory";
  const label = BLOCK_LABEL[kind];
  if (kind === "example") return <ExampleBlock block={block} />;
  if (kind === "note") {
    return (
      <aside className="mx-block is-note">
        <span className="mx-note-icon" aria-hidden="true">
          <IconBulb size={20} />
        </span>
        <div className="mx-block-body">
          <strong className="mx-block-title">
            <MathText text={block.title || t(label)} inline />
          </strong>
          <MathText text={block.body} />
          <Steps steps={block.steps} />
        </div>
      </aside>
    );
  }
  const bareTex = kind === "formula" && !String(block.body || "").includes("$");
  return (
    <section className={`mx-block is-${kind}`}>
      {label ? <span className="mx-block-label">{t(label)}</span> : null}
      {block.title ? (
        <h3 className="mx-block-title">
          <MathText text={block.title} inline />
        </h3>
      ) : null}
      {bareTex ? (
        <MathFormula tex={block.body} className="mx-formula" />
      ) : (
        <MathText text={block.body} className={kind === "formula" ? "mx-formula" : ""} />
      )}
      <Steps steps={block.steps} />
    </section>
  );
}

/* ---------- answers ---------- */

const KEYS = {
  number: ["/", "√", "-", ","],
  roots: [";", "√", "-", "/"],
};

export function optionLabel(exercise, id) {
  return exercise.options?.find((item) => String(item.id) === String(id))?.label ?? id;
}

/** Choice buttons, or a text field with a format hint and a few hard-to-type keys. */
export function AnswerInput({ exercise, value, onChange, onSubmit, disabled, marks = {} }) {
  const inputRef = useRef(null);
  if (exercise.kind === "choice") {
    return (
      <div className="mx-options" role="radiogroup" aria-label={t("math.answerPlaceholder")}>
        {(exercise.options || []).map((option) => {
          const selected = String(value) === String(option.id);
          const mark = marks[String(option.id)];
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              className={`mx-option${selected ? " is-selected" : ""}${mark ? ` is-${mark}` : ""}`}
              onClick={() => onChange(String(option.id))}
            >
              <span className="mx-option-dot" aria-hidden="true" />
              <MathText text={option.label} inline />
            </button>
          );
        })}
      </div>
    );
  }

  const insert = (symbol) => {
    const input = inputRef.current;
    const start = input?.selectionStart ?? value.length;
    const end = input?.selectionEnd ?? value.length;
    const pad = symbol === ";" ? "; " : symbol;
    onChange(`${value.slice(0, start)}${pad}${value.slice(end)}`);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + pad.length, start + pad.length);
    });
  };

  return (
    <div className="mx-answer">
      <div className="mx-answer-row">
        <input
          ref={inputRef}
          type="text"
          className="mx-input"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={t("math.answerPlaceholder")}
          aria-label={t("math.answerPlaceholder")}
          value={value}
          disabled={disabled}
          maxLength={200}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onSubmit?.();
            }
          }}
        />
        {exercise.unit ? <span className="mx-unit">{exercise.unit}</span> : null}
      </div>
      {!disabled ? (
        <div className="mx-keys">
          {(KEYS[exercise.kind] || KEYS.number).map((symbol) => (
            <button key={symbol} type="button" className="mx-key" onClick={() => insert(symbol)} aria-label={symbol}>
              {symbol}
            </button>
          ))}
          <span className="mx-format">{exercise.kind === "roots" ? t("math.hintRoots") : t("math.hintNumber")}</span>
        </div>
      ) : null}
    </div>
  );
}

function Reveal({ exercise, expected, explanation }) {
  return (
    <div className="mx-reveal">
      {expected != null && expected !== "" ? (
        <p>
          <span>{t("math.expected")}:</span>{" "}
          <strong>
            <MathText text={exercise.kind === "choice" ? optionLabel(exercise, expected) : expected} inline />
          </strong>
        </p>
      ) : null}
      {explanation ? (
        <div className="mx-explanation">
          <span>{t("math.explanation")}</span>
          <MathText text={explanation} />
        </div>
      ) : null}
    </div>
  );
}

/* ---------- practice ---------- */

export function PracticeCard({ exercise, index, onSolved }) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const revealed = Boolean(result && (result.correct || result.expected != null));
  const verdict = result?.verdict;

  async function check(giveUp = false) {
    if (busy || revealed) return;
    if (!giveUp && !answer.trim()) return;
    setBusy(true);
    setError("");
    try {
      const data = await checkMathExercise(exercise.id, answer, giveUp);
      setResult(data);
      if (data.correct) onSolved?.(exercise.id);
    } catch (err) {
      setError(err?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setAnswer("");
    setResult(null);
  }

  const marks = {};
  if (exercise.kind === "choice" && result) {
    if (result.expected != null) marks[String(result.expected)] = "correct";
    if (verdict === "wrong" && answer && !marks[String(answer)]) marks[String(answer)] = "wrong";
  }
  let state = "";
  if (verdict === "correct") state = "is-correct";
  else if (verdict === "invalid") state = "is-invalid";
  else if (result) state = revealed ? "is-revealed" : "is-wrong";

  let title = "";
  if (verdict === "correct") title = t("math.correct");
  else if (verdict === "invalid") title = t("math.invalid");
  else if (result) title = revealed ? t("math.revealed") : t("math.wrong");

  return (
    <article className={`sx-card mx-exercise ${state}`}>
      <div className="mx-exercise-head">
        <span className="mx-exercise-num">{t("math.task", { n: index + 1 })}</span>
        {verdict === "correct" ? <Badge tone="teal">{t("math.correct")}</Badge> : null}
      </div>
      <MathText text={exercise.prompt} className="mx-prompt" />
      <AnswerInput
        exercise={exercise}
        value={answer}
        onChange={(next) => {
          setAnswer(next);
          if (verdict === "invalid") setResult(null);
        }}
        onSubmit={() => check(false)}
        disabled={busy || revealed}
        marks={marks}
      />

      {result ? (
        <div className={`mx-feedback ${state}`} role="status" aria-live="polite">
          <span className="mx-feedback-icon" aria-hidden="true">
            {verdict === "correct" ? <IconCheck size={18} /> : verdict === "invalid" ? "?" : <IconX size={18} />}
          </span>
          <div>
            <strong>{title}</strong>
            {verdict === "wrong" && result.hint && !revealed ? (
              <div className="mx-hint">
                <span>{t("math.hint")}:</span> <MathText text={result.hint} inline />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      {revealed ? <Reveal exercise={exercise} expected={result.expected} explanation={result.explanation} /> : null}
      {error ? <p className="mx-error">{error}</p> : null}

      {!revealed ? (
        <div className="mx-actions">
          {verdict === "wrong" ? (
            <>
              <button type="button" className="sx-btn sx-btn-outline mx-btn" onClick={retry} disabled={busy}>
                {t("math.retry")}
              </button>
              <button type="button" className="sx-btn sx-btn-soft mx-btn" onClick={() => check(true)} disabled={busy}>
                {t("math.showAnswer")}
              </button>
            </>
          ) : null}
          <button
            type="button"
            className="sx-btn sx-btn-teal mx-btn"
            onClick={() => check(false)}
            disabled={busy || !answer.trim()}
          >
            {busy ? t("math.checking") : t("math.check")}
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function PracticeSection({ exercises }) {
  const [solved, setSolved] = useState(() => new Set());
  if (!exercises.length) return <FxEmpty icon={IconMath} title={t("math.practiceEmpty")} />;
  return (
    <div className="mx-stack">
      <div className="mx-section-lead">
        <p>{t("math.practiceLead")}</p>
        <Badge tone="teal" plain>
          {t("math.practiceProgress", { done: solved.size, total: exercises.length })}
        </Badge>
      </div>
      {exercises.map((exercise, index) => (
        <PracticeCard
          key={exercise.id}
          exercise={exercise}
          index={index}
          onSolved={(id) => setSolved((prev) => new Set(prev).add(id))}
        />
      ))}
    </div>
  );
}

/* ---------- quiz ---------- */

function QuizResult({ result, exercises, onRetry }) {
  const byId = new Map(exercises.map((item) => [String(item.id), item]));
  return (
    <div className="mx-stack">
      <section className={`sx-card mx-quiz-result ${result.passed ? "is-passed" : "is-failed"}`}>
        <FxRing
          value={result.score_percent}
          max={100}
          size={132}
          stroke={12}
          color={result.passed ? "var(--fx-teal)" : "var(--fx-red)"}
        >
          <strong>{result.score_percent}%</strong>
        </FxRing>
        <div className="mx-quiz-result-copy">
          <span className={`mx-tile ${result.passed ? "is-teal" : "is-red"}`} aria-hidden="true">
            {result.passed ? <IconTrophy size={22} /> : <IconX size={22} />}
          </span>
          <h2>{result.passed ? t("math.quizPassed") : t("math.quizFailed")}</h2>
          <p>{t("math.quizScore", { correct: result.correct_count, total: result.total })}</p>
          {!result.passed ? <p className="sx-muted">{t("math.quizNeed", { pass: result.pass_score })}</p> : null}
          <button type="button" className="sx-btn sx-btn-outline mx-btn" onClick={onRetry}>
            {t("math.quizRetry")}
          </button>
        </div>
      </section>

      {(result.answers || []).map((row, index) => {
        const exercise = byId.get(String(row.exercise)) || { kind: "number", prompt: "", options: [] };
        const given = row.given ? (exercise.kind === "choice" ? optionLabel(exercise, row.given) : row.given) : "";
        return (
          <article key={row.exercise} className={`sx-card mx-exercise ${row.correct ? "is-correct" : "is-wrong"}`}>
            <div className="mx-exercise-head">
              <span className="mx-exercise-num">{t("math.question", { n: index + 1 })}</span>
              <Badge tone={row.correct ? "teal" : "red"}>{row.correct ? t("math.correct") : t("math.wrong")}</Badge>
            </div>
            <MathText text={exercise.prompt} className="mx-prompt" />
            <p className="mx-given">
              <span>{t("math.yourAnswer")}:</span>{" "}
              {given ? <MathText text={given} inline /> : <em>{t("math.noAnswer")}</em>}
            </p>
            <Reveal exercise={exercise} expected={row.expected} explanation={row.explanation} />
          </article>
        );
      })}
    </div>
  );
}

export function QuizSection({ slug, exercises, passScore, onProgress }) {
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const attempts = useAsync(() => listMathQuizAttempts(slug), [slug]);
  const topRef = useRef(null);

  if (!exercises.length) return <FxEmpty icon={IconMath} title={t("math.quizEmpty")} />;

  const unanswered = exercises.filter((item) => !String(answers[item.id] ?? "").trim()).length;
  const past = attempts.data || [];
  const best = past.length ? Math.max(...past.map((item) => item.score_percent || 0)) : null;
  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const payload = Object.fromEntries(exercises.map((item) => [String(item.id), String(answers[item.id] ?? "")]));
      const data = await submitMathQuiz(slug, payload);
      setResult(data);
      if (data.progress) onProgress?.(data.progress);
      attempts.reload();
      scrollTop();
    } catch (err) {
      setError(err?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  function retry() {
    setAnswers({});
    setResult(null);
    scrollTop();
  }

  return (
    <div className="mx-stack mx-anchor" ref={topRef}>
      <div className="mx-section-lead">
        <p>{t("math.quizLead", { count: exercises.length, pass: passScore })}</p>
        {past.length ? (
          <span className="mx-quiz-stats">
            <Badge tone="grey" plain>
              {t("math.quizAttempts", { count: past.length })}
            </Badge>
            <Badge tone="teal" plain>
              {t("math.quizBest", { score: best })}
            </Badge>
          </span>
        ) : null}
      </div>

      {result ? (
        <QuizResult result={result} exercises={exercises} onRetry={retry} />
      ) : (
        <form className="mx-stack" onSubmit={submit}>
          {exercises.map((exercise, index) => (
            <article key={exercise.id} className="sx-card mx-exercise">
              <div className="mx-exercise-head">
                <span className="mx-exercise-num">{t("math.question", { n: index + 1 })}</span>
              </div>
              <MathText text={exercise.prompt} className="mx-prompt" />
              <AnswerInput
                exercise={exercise}
                value={String(answers[exercise.id] ?? "")}
                onChange={(next) => setAnswers((prev) => ({ ...prev, [exercise.id]: next }))}
                disabled={busy}
              />
            </article>
          ))}
          {error ? <p className="mx-error">{error}</p> : null}
          <div className="sx-card mx-quiz-submit">
            <span className="sx-muted">{unanswered ? t("math.quizUnanswered", { count: unanswered }) : null}</span>
            <button type="submit" className="sx-btn sx-btn-teal mx-btn-lg" disabled={busy}>
              {busy ? t("math.quizSubmitting") : t("math.quizSubmit")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
