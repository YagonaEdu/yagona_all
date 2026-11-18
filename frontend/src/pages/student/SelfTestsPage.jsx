import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { activeLanguage } from "@/i18n";
import { createSelfTest, getSelfTestSources, listSelfTests } from "@/services/student";
import { aiAccessError } from "@/utils/aiAccess";
import { formatWhen, pluralRu } from "@/utils/format";
import { CardSkeleton, LoadError, useCabinetHeader } from "./parts";

import { tr } from "@/i18n/studentText";

/* «Проверь себя»: the student builds a practice test from a word list or a lesson material
   (the AI writes the questions), then sees past tests with their scores. */

const KINDS = {
  vocab: ["words", "sentences", "mix"],
  material: ["choice", "short", "mix"],
};
const COUNTS = [5, 10, 20];

export function kindLabel(kind) {
  return (
    {
      words: tr("Слова"),
      sentences: tr("Предложения"),
      mix: tr("Микс"),
      choice: tr("Выбор ответа"),
      short: tr("Короткий ответ"),
    }[kind] || kind
  );
}

function Chips({ label, options, value, onChange }) {
  return (
    <div className="st-selftest-field">
      <span className="st-overline">{label}</span>
      <div className="st-chips" role="radiogroup" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            className={`st-chip${option.value === value ? " is-active" : ""}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function StudentSelfTestsPage() {
  useCabinetHeader(tr("Проверь себя"), tr("Тесты по словарю и материалам курса"));
  const navigate = useNavigate();
  const sources = useAsync(() => getSelfTestSources(), []);
  const history = useAsync(() => listSelfTests(), []);
  const [source, setSource] = useState("vocab");
  const [sourceId, setSourceId] = useState(null);
  const [kind, setKind] = useState("words");
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const list = (source === "vocab" ? sources.data?.vocab_lists : sources.data?.materials) || [];

  // Keep a valid source picked when the tab or the lists change.
  useEffect(() => {
    setSourceId((current) => (list.some((item) => item.id === current) ? current : list[0]?.id || null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, sources.data]);

  const pickSource = (next) => {
    setSource(next);
    setKind(KINDS[next][0]);
  };

  const create = async () => {
    if (!sourceId || busy) return;
    setBusy(true);
    setError("");
    try {
      const test = await createSelfTest({ source, sourceId, kind, count, language: activeLanguage() });
      navigate(`/student/self-tests/${test.id}`, { state: { test } });
    } catch (err) {
      setError(aiAccessError(err) || err.message || tr("Не удалось создать тест"));
      setBusy(false);
    }
  };

  return (
    <div className="st-page st-selftests">
      <section className="st-card">
        <header className="st-card-head">
          <h2>{tr("Новый тест")}</h2>
        </header>

        <Chips
          label={tr("Источник")}
          options={[
            { value: "vocab", label: tr("Словарь") },
            { value: "material", label: tr("Материал") },
          ]}
          value={source}
          onChange={pickSource}
        />

        <div className="st-selftest-field">
          <span className="st-overline">{tr("Из чего составить тест?")}</span>
          {sources.loading && !sources.data ? <CardSkeleton lines={2} /> : null}
          {sources.error ? <LoadError error={sources.error} onRetry={sources.reload} /> : null}
          {sources.data && !list.length ? (
            <p className="st-muted">
              {source === "vocab"
                ? tr("Пока нет словарей. Они появятся, когда преподаватель добавит слова для группы.")
                : tr("Пока нет материалов. Они появятся, когда преподаватель загрузит их в курс.")}
            </p>
          ) : null}
          {list.length ? (
            <div className="st-selftest-sources" role="radiogroup" aria-label={tr("Из чего составить тест?")}>
              {list.map((item) => {
                const meta =
                  source === "vocab"
                    ? pluralRu(item.word_count || 0, [tr("слово"), tr("слова"), tr("слов")])
                    : [item.course_name, item.topic].filter(Boolean).join(" · ");
                return (
                  <label key={item.id} className={`st-selftest-source${item.id === sourceId ? " is-active" : ""}`}>
                    <input
                      type="radio"
                      name="selftest-source"
                      checked={item.id === sourceId}
                      onChange={() => setSourceId(item.id)}
                    />
                    <span>
                      <strong>{item.title}</strong>
                      {meta ? <small>{meta}</small> : null}
                    </span>
                  </label>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="st-selftest-row">
          <Chips
            label={tr("Тип вопросов")}
            options={KINDS[source].map((value) => ({ value, label: kindLabel(value) }))}
            value={kind}
            onChange={setKind}
          />
          <Chips
            label={tr("Сколько вопросов")}
            options={COUNTS.map((value) => ({ value, label: String(value) }))}
            value={count}
            onChange={setCount}
          />
        </div>

        {error ? (
          <p className="st-selftest-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="st-selftest-actions">
          <button type="button" className="y-btn y-btn-primary" onClick={create} disabled={!sourceId || busy}>
            {busy ? tr("Составляем вопросы…") : tr("Начать тест")}
          </button>
          {busy ? <span className="st-muted">{tr("Это может занять до минуты")}</span> : null}
        </div>
      </section>

      <section className="st-card">
        <header className="st-card-head">
          <h2>{tr("Мои тесты")}</h2>
        </header>
        {history.loading && !history.data ? <CardSkeleton lines={3} /> : null}
        {history.error ? <LoadError error={history.error} onRetry={history.reload} /> : null}
        {history.data && !history.data.length ? (
          <p className="st-muted">{tr("Здесь появятся пройденные тесты.")}</p>
        ) : null}
        {history.data?.length ? (
          <ul className="st-selftest-history">
            {history.data.map((item) => {
              const done = item.status === "finished";
              const good = (item.score_percent ?? 0) >= 70;
              return (
                <li key={item.id}>
                  <Link to={`/student/self-tests/${item.id}`}>
                    <span>
                      <strong>{item.source_title}</strong>
                      <small>
                        {kindLabel(item.kind)} · {formatWhen(item.created_at)}
                      </small>
                    </span>
                    {done ? (
                      <b className={good ? "is-good" : "is-low"}>{item.score_percent}%</b>
                    ) : (
                      <em>{tr("{p0} из {p1}", { p0: item.answered_count ?? 0, p1: item.total })}</em>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
