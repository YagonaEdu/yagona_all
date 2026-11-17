import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Banner } from "@/components/ui";
import { activeLanguage, t } from "@/i18n";
import { api } from "@/services/api/client";
import { fetchAll } from "@/services/api/paginate";
import { DemoBadge, IconSpark } from "./AICheckPage";
import { AI_LANGUAGES, aiErrorMessage, getWeakTopics } from "./aiApi";

/* «AI topshiriq»: tasks on the weak topics of a group or a student, saved as a homework draft. */

const DIFFICULTIES = ["easy", "medium", "hard"];

function lang() {
  const value = activeLanguage();
  return AI_LANGUAGES.includes(value) ? value : "uz";
}

function IconCheck() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.2 4.2L19 7" />
    </svg>
  );
}

export default function HomeworkGenerator({ preset }) {
  const { tenantSlug: slug } = useParams();
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [members, setMembers] = useState([]);
  const [group, setGroup] = useState("");
  const [student, setStudent] = useState("");
  const [topics, setTopics] = useState([]);
  const [weak, setWeak] = useState([]);
  const [draft, setDraft] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState("medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetchAll("/groups?page_size=100")
      .then((rows) => setGroups(rows.filter((row) => row.status !== "archived")))
      .catch(() => setGroups([]));
    fetchAll("/students?page_size=100")
      .then(setStudents)
      .catch(() => setStudents([]));
  }, []);

  // Coming from a notebook check: the student, their group and the topic are filled in.
  useEffect(() => {
    if (!preset) return;
    setStudent(preset.student || "");
    if (preset.topic) setTopics([preset.topic]);
  }, [preset]);

  useEffect(() => {
    if (!preset?.student || group || !groups.length) return;
    fetchAll(`/enrollments?student=${preset.student}&status=active&page_size=50`)
      .then((rows) => {
        const own = rows.find((row) => groups.some((item) => String(item.id) === String(row.group)));
        if (own) setGroup(String(own.group));
      })
      .catch(() => {});
  }, [preset, groups, group]);

  useEffect(() => {
    setResult(null);
    setSaved(false);
    if (!group) {
      setMembers([]);
      setWeak([]);
      return;
    }
    fetchAll(`/enrollments?group=${group}&status=active&page_size=100`)
      .then((rows) => setMembers(rows.map((row) => String(row.student))))
      .catch(() => setMembers([]));
  }, [group]);

  useEffect(() => {
    if (!group && !student) return;
    const load = student
      ? getWeakTopics(student, group)
      : api.get(`/ai/groups/${group}/weak-topics`);
    load
      .then((data) => {
        const found = (data?.topics || []).filter((row) => row.topic && row.topic !== "—");
        setWeak(found);
        setTopics((current) => (preset?.topic && current.length ? current : found.slice(0, 2).map((row) => row.topic)));
      })
      .catch(() => setWeak([]));
  }, [group, student, preset]);

  function addTopic(event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const value = draft.trim();
    if (value && !topics.includes(value) && topics.length < 5) setTopics([...topics, value]);
    setDraft("");
  }

  function toggleTopic(topic) {
    setTopics((current) =>
      current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic].slice(0, 5),
    );
  }

  // A topic typed but not yet confirmed with Enter counts too.
  const pending = draft.trim();
  const chosen = pending && !topics.includes(pending) ? [...topics, pending].slice(0, 5) : topics;
  const blocker = !group ? "ai.genNeedGroup" : !chosen.length ? "ai.genNeedTopic" : "";

  async function generate() {
    if (blocker) return;
    if (chosen !== topics) {
      setTopics(chosen);
      setDraft("");
    }
    setBusy(true);
    setError("");
    setSaved(false);
    setResult(null);
    try {
      const data = await api.post("/ai/homework-generator", {
        group: group || null,
        student: student || null,
        topics: chosen,
        count: Number(count),
        difficulty,
        language: lang(),
      });
      setResult(data);
    } catch (err) {
      setError(aiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!result || !group) return;
    setSaving(true);
    setError("");
    try {
      const due = new Date(Date.now() + 3 * 24 * 3600 * 1000);
      due.setHours(18, 0, 0, 0);
      await api.post("/homeworks", {
        group,
        title: result.title,
        description: result.description,
        max_score: result.tasks.length,
        due_at: due.toISOString(),
        is_published: false,
      });
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const groupStudents = students
    .filter((row) => members.includes(String(row.id)))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  return (
    <div className="aic-gen">
      <section className="aic-card aic-form">
        <div className="aic-card-head">
          <span className="aic-card-icon">
            <IconSpark />
          </span>
          <div>
            <h2>{t("ai.genTitle")}</h2>
            <p className="aic-card-sub">{t("ai.genSub")}</p>
          </div>
        </div>
        {error ? <Banner>{error}</Banner> : null}
        <div className="aic-row aic-row-even">
          <label className="aic-field">
            <span>{t("ai.genGroup")}</span>
            <select value={group} onChange={(event) => { setGroup(event.target.value); setStudent(""); }}>
              <option value="">{t("ai.genPickGroup")}</option>
              {groups.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
          <label className="aic-field">
            <span>{t("ai.genStudent")}</span>
            <select value={student} onChange={(event) => setStudent(event.target.value)} disabled={!group}>
              <option value="">{t("ai.genWholeGroup")}</option>
              {groupStudents.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.full_name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="aic-field">
          <span>{t("ai.genTopics")}</span>
          <div className="aic-topics">
            {[...new Set([...weak.map((row) => row.topic), ...topics])].map((topic) => {
              const stat = weak.find((row) => row.topic === topic);
              return (
                <button
                  key={topic}
                  type="button"
                  className={`aic-topic-chip${topics.includes(topic) ? " is-on" : ""}`}
                  onClick={() => toggleTopic(topic)}
                  aria-pressed={topics.includes(topic)}
                >
                  {topics.includes(topic) ? <IconCheck /> : null}
                  {topic}
                  {stat ? <small>{t("ai.genMistakes", { count: stat.count })}</small> : null}
                </button>
              );
            })}
            <input
              className="aic-topic-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={addTopic}
              placeholder={t("ai.genAddTopic")}
              maxLength={80}
            />
          </div>
          <small>{weak.length ? t("ai.genTopicsHint") : group ? t("ai.genNoTopics") : ""}</small>
        </div>

        <div className="aic-row aic-row-even">
          <label className="aic-field">
            <span>{t("ai.genCount")}</span>
            <input type="number" min="3" max="10" value={count} onChange={(event) => setCount(event.target.value)} />
          </label>
          <div className="aic-field">
            <span>{t("ai.genDifficulty")}</span>
            <div className="aic-seg" role="radiogroup" aria-label={t("ai.genDifficulty")}>
              {DIFFICULTIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={difficulty === item}
                  className={difficulty === item ? "is-on" : ""}
                  onClick={() => setDifficulty(item)}
                >
                  {t(`ai.diff_${item}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="aic-btn aic-btn-primary aic-btn-lg"
          onClick={generate}
          disabled={busy || Boolean(blocker)}
        >
          {busy ? <span className="aic-spinner" aria-hidden="true" /> : <IconSpark />}
          {busy ? t("ai.genWorking") : t("ai.genRun")}
        </button>
        {blocker && !busy ? <p className="aic-gen-blocker">{t(blocker)}</p> : null}
      </section>

      {result ? (
        <section className="aic-card aic-gen-result">
          <div className="aic-gen-head">
            <div>
              <h2>
                {result.title} {result.demo ? <DemoBadge /> : null}
              </h2>
              {result.intro ? <p>{result.intro}</p> : null}
            </div>
            <div className="aic-gen-topics">
              {result.topics.map((topic) => (
                <span key={topic} className="aic-chip">
                  {topic}
                </span>
              ))}
            </div>
          </div>
          <ol className="aic-gen-tasks">
            {result.tasks.map((task, index) => (
              <li key={`${index}-${task.text}`}>
                <span className="aic-gen-n">{index + 1}</span>
                <div>
                  <p className="aic-gen-text">{task.text}</p>
                  {task.answer ? (
                    <p className="aic-gen-answer">
                      <em>{t("ai.genAnswer")}:</em> {task.answer}
                      {task.verified === true ? (
                        <span className="aic-gen-ok">
                          <IconCheck /> {t("ai.genVerified")}
                        </span>
                      ) : null}
                      {task.verified === false ? (
                        <span className="aic-gen-fixed">{t("ai.genCorrected", { ai: task.ai_answer || "?" })}</span>
                      ) : null}
                    </p>
                  ) : null}
                  {task.hint ? (
                    <p className="aic-gen-hint">
                      <em>{t("ai.genHint")}:</em> {task.hint}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {result.ai_available === false ? <p className="aic-report-warn">{t("ai.aiFallback")}</p> : null}
          <p className="aic-muted">{t("ai.genAnswersPrivate")}</p>
          {saved ? (
            <p className="aic-none">
              <IconCheck /> {t("ai.genSaved")}{" "}
              <Link to={`/education/${slug}/assignments`}>{t("ai.genOpenHomework")}</Link>
            </p>
          ) : (
            <button type="button" className="aic-btn aic-btn-confirm aic-btn-lg" onClick={save} disabled={saving}>
              {saving ? <span className="aic-spinner" aria-hidden="true" /> : <IconCheck />}
              {t("ai.genSave")}
            </button>
          )}
        </section>
      ) : null}
    </div>
  );
}
