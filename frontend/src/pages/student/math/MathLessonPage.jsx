/* One lesson: Theory → Practice → Quiz, with time tracking and lesson completion. */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { t } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import { useCabinetHeader } from "../parts";
import { CardSkeleton } from "../fx";
import { IconCheck, IconChevronLeft, IconChevronRight, IconClock } from "../icons";
import { IconTrophy } from "./mathIcons";
import { addMathTime, completeMathLesson, getMathLesson, openMathLesson } from "./mathApi";
import { BackToMath, MathLoadError, StatusBadge, lessonPath, topicPath } from "./mathParts";
import { PracticeSection, QuizSection, TheoryBlock } from "./lessonParts";
import MathText, { plainMath } from "./MathText";

const TICK_MS = 30000;
const MAX_REPORT_SEC = 120;

/** Marks the lesson opened and reports visible time every 30 s (the backend caps the total). */
function useLessonTimer(slug, enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    openMathLesson(slug).catch(() => {
      /* progress is best-effort */
    });
    let last = Date.now();
    const report = () => {
      const now = Date.now();
      const seconds = Math.min(MAX_REPORT_SEC, Math.round((now - last) / 1000));
      last = now;
      if (document.visibilityState === "visible" && seconds >= 5) {
        addMathTime(slug, seconds).catch(() => {});
      }
    };
    const id = setInterval(report, TICK_MS);
    // Time in a hidden tab is not counted: flush on hide, restart the clock on return.
    const onVisibility = () => {
      if (document.visibilityState === "visible") last = Date.now();
    };
    const onHide = () => {
      if (document.visibilityState !== "visible") return;
      report();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHide);
      report();
    };
  }, [slug, enabled]);
}

function DoneBanner({ next }) {
  return (
    <section className="mx-done" role="status">
      <span className="mx-tile is-teal" aria-hidden="true">
        <IconTrophy size={22} />
      </span>
      <div>
        <strong>{t("math.lessonDone")}</strong>
        <p>{t("math.lessonDoneBody")}</p>
      </div>
      {next ? (
        <Link to={lessonPath(next.slug)} className="sx-btn sx-btn-teal mx-btn">
          {t("math.nextLesson")}
          <IconChevronRight size={16} />
        </Link>
      ) : null}
    </section>
  );
}

function MarkDone({ slug, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function mark() {
    setBusy(true);
    setError("");
    try {
      onDone(await completeMathLesson(slug));
    } catch (err) {
      setError(err?.message || "Error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sx-card mx-mark">
      <p>{t("math.markDoneLead")}</p>
      {error ? <p className="mx-error">{error}</p> : null}
      <button type="button" className="sx-btn sx-btn-teal mx-btn-lg" onClick={mark} disabled={busy}>
        <IconCheck size={16} />
        {busy ? t("math.saving") : t("math.markDone")}
      </button>
    </section>
  );
}

function Neighbours({ previous, next }) {
  if (!previous && !next) return null;
  return (
    <nav className="mx-neighbours" aria-label={t("math.nextLesson")}>
      {previous ? (
        <Link to={lessonPath(previous.slug)} className="mx-neighbour">
          <IconChevronLeft size={18} />
          <span>
            <small>{t("math.prevLesson")}</small>
            <strong>{plainMath(previous.title)}</strong>
          </span>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link to={lessonPath(next.slug)} className="mx-neighbour is-next">
          <span>
            <small>{t("math.nextLesson")}</small>
            <strong>{plainMath(next.title)}</strong>
          </span>
          <IconChevronRight size={18} />
        </Link>
      ) : null}
    </nav>
  );
}

function Lesson({ lesson }) {
  const [progress, setProgress] = useState(lesson.progress);
  const [tab, setTab] = useState("theory");
  const tabs = [
    { id: "theory", label: t("math.tabTheory"), count: lesson.blocks.length },
    lesson.practice.length ? { id: "practice", label: t("math.tabPractice"), count: lesson.practice.length } : null,
    lesson.quiz.length ? { id: "quiz", label: t("math.tabQuiz"), count: lesson.quiz.length } : null,
  ].filter(Boolean);
  const completed = progress?.status === "completed";
  const hasQuiz = lesson.quiz.length > 0;
  const tabIndex = tabs.findIndex((item) => item.id === tab);
  const nextTab = tabs[tabIndex + 1];

  const go = (id) => {
    setTab(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="sx-page mx-page">
      <BackToMath to={topicPath(lesson.topic)} label={lesson.topic_title || t("math.backToTopic")} />

      <header className="sx-card mx-lesson-head">
        <span className="mx-kicker">{lesson.topic_title}</span>
        <h2>
          <MathText text={lesson.title} inline />
        </h2>
        <div className="mx-lesson-head-meta">
          <span>
            <IconClock size={16} /> {t("math.minutes", { count: lesson.minutes || 0 })}
          </span>
          <StatusBadge progress={progress} />
          {progress?.best_quiz_score != null ? <span>{t("math.bestScore", { score: progress.best_quiz_score })}</span> : null}
        </div>
        {tabs.length > 1 ? (
          <div className="mx-stepper" role="tablist" aria-label={lesson.title}>
            {tabs.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`mx-step${tab === item.id ? " is-active" : ""}${index < tabIndex ? " is-past" : ""}`}
                onClick={() => go(item.id)}
              >
                <span className="mx-step-dot" aria-hidden="true">
                  {index < tabIndex ? <IconCheck size={14} /> : index + 1}
                </span>
                <span>{item.label}</span>
                <small>{item.count}</small>
              </button>
            ))}
          </div>
        ) : null}
      </header>

      {completed ? <DoneBanner next={lesson.next} /> : null}

      <div role="tabpanel" className="mx-panel">
        {tab === "theory" ? (
          <div className="mx-stack">
            {lesson.blocks.length ? (
              lesson.blocks.map((block) => <TheoryBlock key={block.id} block={block} />)
            ) : (
              <p className="sx-muted">{t("math.theoryEmpty")}</p>
            )}
          </div>
        ) : null}
        {tab === "practice" ? <PracticeSection exercises={lesson.practice} /> : null}
        {tab === "quiz" ? (
          <QuizSection slug={lesson.slug} exercises={lesson.quiz} passScore={lesson.pass_score} onProgress={setProgress} />
        ) : null}
      </div>

      {nextTab ? (
        <div className="mx-continue">
          <button type="button" className="sx-btn sx-btn-teal mx-btn-lg" onClick={() => go(nextTab.id)}>
            {nextTab.id === "quiz" ? t("math.toQuiz") : t("math.toPractice")}
            <IconChevronRight size={16} />
          </button>
        </div>
      ) : null}

      {!hasQuiz && !completed && !nextTab ? <MarkDone slug={lesson.slug} onDone={setProgress} /> : null}

      <Neighbours previous={lesson.previous} next={lesson.next} />
    </div>
  );
}

export default function MathLessonPage() {
  const { slug } = useParams();
  const lesson = useAsync(() => getMathLesson(slug), [slug]);
  const data = lesson.data?.slug === slug ? lesson.data : null;
  useCabinetHeader(data ? plainMath(data.title) : t("math.title"), data?.topic_title || t("math.subtitle"));
  useLessonTimer(slug, Boolean(data));

  if (lesson.error) {
    return (
      <div className="sx-page mx-page">
        <BackToMath />
        <MathLoadError error={lesson.error} onRetry={lesson.reload} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="sx-page mx-page">
        <BackToMath />
        <CardSkeleton lines={2} />
        <CardSkeleton lines={6} />
      </div>
    );
  }
  const normalized = { ...data, blocks: data.blocks || [], practice: data.practice || [], quiz: data.quiz || [] };
  return <Lesson key={data.slug} lesson={normalized} />;
}
