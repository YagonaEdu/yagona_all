/*
 * Vocabulary practice tasks besides the flashcard:
 *  - ChoiceTask: the word (or its translation) and 4 options; keys 1–4 pick, Enter → next.
 *  - SentenceTask: write your own sentence with the word; Yagona AI checks it.
 * The choice is saved by the page (onAnswer); the sentence is saved by the server while checking.
 */
import { useEffect, useRef, useState } from "react";
import { activeLanguage } from "@/i18n";
import { tr } from "@/i18n/studentText";
import { checkVocabSentence } from "@/services/student";
import { aiAccessError } from "@/utils/aiAccess";
import { SpeakButton, translationText } from "./vocabParts";

function lang() {
  const value = activeLanguage();
  return ["uz", "ru", "en"].includes(value) ? value : "uz";
}

export function ChoiceTask({ card, exercise, onAnswer, onNext, saving }) {
  const [picked, setPicked] = useState(null);
  const reverse = exercise.mode === "reverse";
  const show = (value) => (reverse ? value : translationText(value));
  const correct =
    picked !== null && exercise.options[picked] === exercise.answer;

  useEffect(() => setPicked(null), [card.id]);

  function pick(index) {
    if (picked !== null || saving) return;
    setPicked(index);
    onAnswer(exercise.options[index] === exercise.answer);
  }

  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.("input, textarea, select")) return;
      const number = Number(event.key);
      if (picked === null && number >= 1 && number <= exercise.options.length)
        pick(number - 1);
      else if (
        picked !== null &&
        (event.key === "Enter" || event.code === "Space")
      ) {
        event.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <section className="st-task" aria-live="polite">
      <span className="st-task-kind">
        {reverse ? tr("Выберите слово") : tr("Выберите перевод")}
      </span>
      <div className="st-task-prompt">
        <strong lang={reverse ? undefined : "en"}>
          {reverse ? translationText(exercise.prompt) : exercise.prompt}
        </strong>
        {!reverse && card.transcription ? (
          <span lang="en">{card.transcription}</span>
        ) : null}
        {!reverse ? (
          <SpeakButton text={card.term} className="st-task-speak" />
        ) : null}
      </div>
      <div
        className="st-task-options"
        role="group"
        aria-label={tr("Варианты ответа")}
      >
        {exercise.options.map((option, index) => {
          const state =
            picked === null
              ? ""
              : option === exercise.answer
                ? " is-right"
                : index === picked
                  ? " is-wrong"
                  : " is-dim";
          return (
            <button
              key={option}
              type="button"
              className={`st-task-option${state}`}
              onClick={() => pick(index)}
              disabled={picked !== null || saving}
              lang={reverse ? "en" : undefined}
            >
              <kbd>{index + 1}</kbd>
              <span>{show(option)}</span>
            </button>
          );
        })}
      </div>
      {picked !== null ? (
        <div className={`st-task-result${correct ? " is-right" : " is-wrong"}`}>
          <span>
            {correct
              ? tr("Верно!")
              : `${tr("Правильный ответ")}: ${show(exercise.answer)}`}
          </span>
          <button
            type="button"
            className="y-btn y-btn-primary"
            onClick={onNext}
            autoFocus
          >
            {tr("Дальше")} <kbd>Enter</kbd>
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function SentenceTask({ card, onDone }) {
  const [text, setText] = useState("");
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    setText("");
    setResult(null);
    setError("");
    inputRef.current?.focus();
  }, [card.id]);

  async function check() {
    const sentence = text.trim();
    if (!sentence || checking) return;
    setChecking(true);
    setError("");
    try {
      setResult(await checkVocabSentence(card.id, sentence, lang()));
    } catch (exc) {
      setError(aiAccessError(exc) || exc.message || tr("AI сейчас не ответил. Попробуй ещё раз."));
    } finally {
      setChecking(false);
    }
  }

  return (
    <section className="st-task" aria-live="polite">
      <span className="st-task-kind">{tr("Составьте предложение")}</span>
      <div className="st-task-prompt">
        <strong lang="en">{card.term}</strong>
        <span>{translationText(card.translation)}</span>
        <SpeakButton text={card.term} className="st-task-speak" />
      </div>
      {!result ? (
        <form
          className="st-task-sentence"
          onSubmit={(event) => {
            event.preventDefault();
            check();
          }}
        >
          <textarea
            ref={inputRef}
            rows={2}
            maxLength={300}
            value={text}
            lang="en"
            placeholder={tr("Напишите своё предложение со словом «{p0}»", {
              p0: card.term,
            })}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                check();
              }
            }}
          />
          <button
            type="submit"
            className="y-btn y-btn-primary"
            disabled={!text.trim() || checking}
          >
            {checking ? tr("AI проверяет…") : tr("Проверить")}
          </button>
          {error ? (
            <p className="st-field-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <div
          className={`st-task-review${result.correct ? " is-right" : " is-wrong"}`}
        >
          <strong>
            {result.correct
              ? tr("Отлично, слово использовано верно!")
              : tr("Почти! Посмотрите исправление")}
          </strong>
          <p>{result.feedback}</p>
          {result.corrected && result.corrected !== text.trim() ? (
            <p>
              <span className="st-task-label">{tr("Исправлено")}:</span>{" "}
              <q lang="en">{result.corrected}</q>
            </p>
          ) : null}
          {result.example ? (
            <p>
              <span className="st-task-label">{tr("Ещё пример")}:</span>{" "}
              <q lang="en">{result.example}</q>
            </p>
          ) : null}
          <button
            type="button"
            className="y-btn y-btn-primary"
            onClick={() => onDone(result.correct)}
            autoFocus
          >
            {tr("Дальше")}
          </button>
        </div>
      )}
    </section>
  );
}
