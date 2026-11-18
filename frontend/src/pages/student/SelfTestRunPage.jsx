import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { activeLanguage } from "@/i18n";
import { answerSelfTest, finishSelfTest, getSelfTest } from "@/services/student";
import { aiAccessError } from "@/utils/aiAccess";
import { IconArrowLeft } from "./icons";
import { CardSkeleton, LoadError, Ring, useCabinetHeader } from "./parts";

import { tr } from "@/i18n/studentText";

/* One self-test, one question at a time, no timer. Every answer is checked and explained
   right away; the test can be left and continued later. Finished tests show the review. */

function instruction(question) {
  return (
    {
      choice: tr("Выберите правильный ответ"),
      sentence: tr("Составьте предложение с этим словом"),
      short: tr("Ответьте своими словами"),
    }[question.question_type] || tr("Напишите перевод")
  );
}

const textual = (question) => question.question_type !== "choice";
// Sentence and short answers get the AI's own comment; for the others it only repeats the verdict.
const hasComment = (question) => question.question_type === "sentence" || question.question_type === "short";

/* The right answer, unless it is a sentence task or the AI comment already names it. */
function rightAnswer(question) {
  const expected = (question.expected || "").trim();
  if (question.is_correct || !expected || question.question_type === "sentence") return "";
  const comment = hasComment(question) ? (question.feedback || "").toLowerCase() : "";
  return comment.includes(expected.toLowerCase()) ? "" : expected;
}

function firstOpen(test) {
  const index = (test?.questions || []).findIndex((q) => !q.answered_at);
  return index === -1 ? 0 : index;
}

function Verdict({ question }) {
  const ok = question.is_correct;
  const right = rightAnswer(question);
  const comment = hasComment(question) ? (question.feedback || "").trim() : "";
  return (
    <div className={`st-selftest-verdict ${ok ? "is-right" : "is-wrong"}`} role="status">
      <strong>{ok ? tr("Верно") : tr("Неверно")}</strong>
      {right ? <p>{tr("Правильный ответ: {p0}", { p0: right })}</p> : null}
      {comment ? <p>{comment}</p> : null}
      {question.explanation ? <small>{question.explanation}</small> : null}
    </div>
  );
}

function Result({ test }) {
  const score = test.score_percent ?? 0;
  const good = score >= 70;
  return (
    <>
      <section className={`st-result${good ? " is-passed" : " is-failed"}`}>
        <Ring value={score} max={100} size={148} stroke={13} tone={good ? "teal" : "danger"}>
          <strong>{score}%</strong>
          <span>{tr("результат")}</span>
        </Ring>
        <div className="st-result-copy">
          <span className="st-result-eyebrow">{tr("Тест завершён")}</span>
          <h1>{test.source_title}</h1>
          <dl className="st-result-stats">
            <div>
              <dd>{test.correct_count ?? 0}</dd>
              <dt>{tr("правильно")}</dt>
            </div>
            <div>
              <dd>{(test.total ?? 0) - (test.correct_count ?? 0)}</dd>
              <dt>{tr("ошибок")}</dt>
            </div>
            <div>
              <dd>{test.total ?? 0}</dd>
              <dt>{tr("вопросов")}</dt>
            </div>
          </dl>
        </div>
      </section>

      <section className="st-card">
        <header className="st-card-head">
          <h2>{tr("Разбор ответов")}</h2>
          <Link to="/student/self-tests" className="y-btn y-btn-primary y-btn-sm">
            {tr("Ещё тест")}
          </Link>
        </header>
        <ol className="st-review st-selftest-review">
          {test.questions.map((q, index) => {
            const right = rightAnswer(q);
            const comment = !q.is_correct && hasComment(q) ? (q.feedback || "").trim() : "";
            return (
              <li key={q.id} className={q.is_correct ? "is-correct" : ""}>
                <span className="st-review-num">{index + 1}</span>
                <div className="st-review-body">
                  <strong>{q.prompt}</strong>
                  <dl>
                    <div className={q.is_correct ? "is-right" : "is-wrong"}>
                      <dt>{tr("Ваш ответ")}</dt>
                      <dd>{q.given_answer || tr("— нет ответа —")}</dd>
                    </div>
                    {right ? (
                      <div className="is-right">
                        <dt>{tr("Правильно")}</dt>
                        <dd>{right}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {comment ? <p className="st-selftest-comment">{comment}</p> : null}
                  {q.explanation ? <p className="st-muted">{q.explanation}</p> : null}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}

export default function StudentSelfTestRunPage() {
  useCabinetHeader(tr("Проверь себя"), tr("Тесты по словарю и материалам курса"));
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const passed = location.state?.test;
  const [test, setTest] = useState(passed && String(passed.id) === String(id) ? passed : null);
  const [loadError, setLoadError] = useState(null);
  const [index, setIndex] = useState(() => firstOpen(test));
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (test && String(test.id) === String(id)) return;
    let alive = true;
    setLoadError(null);
    getSelfTest(id)
      .then((data) => {
        if (!alive) return;
        setTest(data);
        setIndex(firstOpen(data));
      })
      .catch((err) => alive && setLoadError(err));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, attempt]);

  const question = test?.questions?.[index];

  useEffect(() => {
    setDraft("");
    setError("");
    if (question && !question.answered_at) inputRef.current?.focus();
  }, [question?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loadError) {
    return (
      <div className="st-page">
        <LoadError error={loadError} onRetry={() => setAttempt((value) => value + 1)} />
      </div>
    );
  }
  if (!test) {
    return (
      <div className="st-page">
        <CardSkeleton lines={4} />
      </div>
    );
  }

  const back = (
    <Link to="/student/self-tests" className="st-back">
      <IconArrowLeft size={18} />
      {tr("К тестам")}
    </Link>
  );

  if (test.status === "finished") {
    return (
      <div className="st-page">
        {back}
        <Result test={test} />
      </div>
    );
  }
  if (!question) {
    return (
      <div className="st-page">
        {back}
        <p className="st-muted">{tr("В этом тесте нет вопросов.")}</p>
      </div>
    );
  }

  const answered = Boolean(question.answered_at);
  const last = index === test.questions.length - 1;

  const send = async (value) => {
    if (busy || answered || !String(value).trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await answerSelfTest(test.id, question.id, value, activeLanguage());
      setTest((current) => ({
        ...current,
        questions: current.questions.map((item) => (item.id === updated.id ? updated : item)),
      }));
    } catch (err) {
      setError(aiAccessError(err) || err.message || tr("Не удалось проверить ответ"));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setError("");
    try {
      setTest(await finishSelfTest(test.id));
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(err.message || tr("Не удалось завершить тест"));
    } finally {
      setBusy(false);
    }
  };

  const next = () => (last ? finish() : setIndex((value) => value + 1));

  return (
    <div className="st-page st-selftest-run">
      {back}
      <div className="st-selftest-progress">
        <span>{tr("Вопрос {p0} из {p1}", { p0: index + 1, p1: test.questions.length })}</span>
        <div className="st-progress-track" aria-hidden="true">
          <span style={{ width: `${((index + 1) / test.questions.length) * 100}%` }} />
        </div>
      </div>

      <section className="st-exam-card st-selftest-card" aria-labelledby="selftest-question">
        {test.is_demo ? <p className="st-muted">{tr("Демо-режим: вопросы без ИИ.")}</p> : null}
        <span className="st-overline">{instruction(question)}</span>
        <h1 id="selftest-question">{question.prompt}</h1>

        {question.question_type === "choice" ? (
          <div className="st-exam-options" role="radiogroup" aria-labelledby="selftest-question">
            {question.options.map((option, optionIndex) => {
              const chosen = question.given_answer === option;
              const right = answered && option === question.expected;
              const wrong = answered && chosen && !right;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  disabled={answered || busy}
                  className={`st-exam-option${right ? " is-right" : ""}${wrong ? " is-wrong" : ""}`}
                  onClick={() => send(option)}
                >
                  <kbd>{right ? "✓" : wrong ? "✕" : optionIndex + 1}</kbd>
                  <span>{option}</span>
                </button>
              );
            })}
          </div>
        ) : answered ? (
          <p className="st-selftest-given">{question.given_answer}</p>
        ) : (
          <form
            className="st-exam-typing"
            onSubmit={(event) => {
              event.preventDefault();
              send(draft);
            }}
          >
            <label className="st-sr-only" htmlFor="selftest-answer">
              {tr("Ваш ответ")}
            </label>
            {question.question_type === "typing" ? (
              <input
                id="selftest-answer"
                ref={inputRef}
                type="text"
                value={draft}
                autoComplete="off"
                spellCheck={false}
                maxLength={300}
                disabled={busy}
                placeholder={tr("Введите ответ и нажмите Enter")}
                onChange={(event) => setDraft(event.target.value)}
              />
            ) : (
              <textarea
                id="selftest-answer"
                ref={inputRef}
                value={draft}
                rows={3}
                maxLength={1000}
                disabled={busy}
                placeholder={tr("Ваш ответ…")}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) send(draft);
                }}
              />
            )}
          </form>
        )}

        {answered ? <Verdict question={question} /> : null}
        {error ? (
          <p className="st-selftest-error" role="alert">
            {error}
          </p>
        ) : null}

        <div className="st-selftest-actions">
          {answered ? (
            <button type="button" className="y-btn y-btn-primary" onClick={next} disabled={busy}>
              {last ? tr("Завершить тест") : tr("Дальше")}
            </button>
          ) : textual(question) ? (
            <button
              type="button"
              className="y-btn y-btn-primary"
              onClick={() => send(draft)}
              disabled={busy || !draft.trim()}
            >
              {busy ? tr("Проверяем…") : tr("Проверить")}
            </button>
          ) : busy ? (
            <span className="st-muted">{tr("Проверяем…")}</span>
          ) : null}
          <button type="button" className="y-btn y-btn-ghost" onClick={() => navigate("/student/self-tests")}>
            {tr("Продолжить позже")}
          </button>
        </div>
      </section>
    </div>
  );
}
