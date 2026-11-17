/* «Математика» dashboard: progress, stats, next lesson, recent lessons and the library. */
import { Link } from "react-router-dom";
import { t } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import { useCabinetHeader, useStudentCabinet } from "../parts";
import { CardSkeleton, FxEmpty, FxRing, Kpi, KpiSkeleton } from "../fx";
import { IconCheck, IconClock } from "../icons";
import { IconFlame, IconMath, IconPlay, IconTarget } from "./mathIcons";
import { getMathSummary, isMathDisabled, listMathCategories } from "./mathApi";
import {
  CategoryIcon,
  LessonRow,
  MathDisabled,
  MathLoadError,
  StatusBadge,
  TopicCard,
  formatDuration,
  lessonPath,
  percent,
} from "./mathParts";
import MathText from "./MathText";

function firstName(name) {
  const value = String(name || "").trim();
  return value && !/^[+\d]/.test(value) ? value.split(/\s+/)[0] : "";
}

function Hero({ summary, name }) {
  const total = summary.lessons_total || 0;
  const done = summary.lessons_completed || 0;
  const pct = summary.progress_percent || 0;
  return (
    <section className="mx-hero">
      <div className="mx-hero-copy">
        <span className="mx-hero-kicker">{t("math.title")}</span>
        <h2>{name ? t("math.welcome", { name }) : t("math.welcomeAnon")}</h2>
        <p>{t("math.heroLead")}</p>
        <div className="mx-hero-bar">
          <span>
            {t("math.progressOf", { done, total })} · {t("math.progressLabel")}
          </span>
          <div className="mx-hero-track" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
      <div className="mx-hero-ring">
        <FxRing value={pct} max={100} size={148} stroke={14} color="#5fe0d2" track="rgba(255,255,255,0.14)">
          <strong>{pct}%</strong>
          <span>{t("math.progressOf", { done, total })}</span>
        </FxRing>
      </div>
    </section>
  );
}

function NextLessonCard({ lesson }) {
  if (!lesson) {
    return (
      <section className="sx-card mx-next is-done">
        <span className="mx-tile is-teal" aria-hidden="true">
          <IconCheck size={24} />
        </span>
        <div className="mx-next-copy">
          <h2>{t("math.allDone")}</h2>
          <p className="sx-muted">{t("math.allDoneBody")}</p>
        </div>
      </section>
    );
  }
  const started = lesson.progress?.status === "in_progress";
  return (
    <section className="sx-card mx-next">
      <div className="mx-next-head">
        <span className="mx-tile is-blue" aria-hidden="true">
          <IconPlay size={22} />
        </span>
        <span className="mx-next-kicker">{started ? t("math.continueTitle") : t("math.nextTitle")}</span>
        <StatusBadge progress={lesson.progress} />
      </div>
      <div className="mx-next-copy">
        <h2>
          <MathText text={lesson.title} inline />
        </h2>
        <p className="sx-muted">
          {lesson.topic_title} · {t("math.minutes", { count: lesson.minutes || 0 })}
        </p>
        {lesson.summary ? <MathText text={lesson.summary} className="mx-next-summary" /> : null}
      </div>
      <Link to={lessonPath(lesson.slug)} className="sx-btn sx-btn-teal mx-btn-lg">
        <IconPlay size={16} />
        {started ? t("math.continueLesson") : t("math.startLesson")}
      </Link>
    </section>
  );
}

function Stats({ summary }) {
  const correct = summary.correct_answers || 0;
  const wrong = summary.wrong_answers || 0;
  return (
    <div className="sx-kpis mx-kpis">
      <Kpi
        icon={IconCheck}
        tone="teal"
        label={t("math.kpiSolved")}
        value={summary.solved_exercises ?? 0}
        note={t("math.kpiSolvedNote", { count: summary.attempts ?? 0 })}
      />
      <Kpi icon={IconFlame} tone="amber" label={t("math.kpiStreak")} value={summary.streak_days ?? 0} note={t("math.kpiStreakNote")} />
      <Kpi icon={IconClock} tone="blue" label={t("math.kpiTime")} value={formatDuration(summary.time_spent_sec)} note={t("math.kpiTimeNote")} />
      <Kpi
        icon={IconTarget}
        tone="violet"
        label={t("math.kpiAccuracy")}
        value={correct + wrong ? `${percent(correct, correct + wrong)}%` : "—"}
        note={t("math.kpiAccuracyNote", { correct, wrong })}
      />
    </div>
  );
}

function Library({ categories }) {
  if (categories.loading && !categories.data) {
    return (
      <div className="mx-topics">
        <CardSkeleton lines={2} />
        <CardSkeleton lines={2} />
        <CardSkeleton lines={2} />
      </div>
    );
  }
  if (categories.error) return <MathLoadError error={categories.error} onRetry={categories.reload} />;
  const list = categories.data || [];
  if (!list.length) {
    return <FxEmpty icon={IconMath} title={t("math.emptyLibrary")} body={t("math.emptyLibraryBody")} />;
  }
  return (
    <div className="mx-library">
      {list.map((category) => (
        <section key={category.id} className="mx-category" aria-labelledby={`mx-cat-${category.id}`}>
          <header className="mx-category-head">
            <span className="mx-tile" aria-hidden="true">
              <CategoryIcon name={category.icon} />
            </span>
            <div>
              <h3 id={`mx-cat-${category.id}`}>{category.title}</h3>
              {category.description ? <p className="sx-muted">{category.description}</p> : null}
            </div>
          </header>
          {category.topics?.length ? (
            <div className="mx-topics">
              {category.topics.map((topic) => (
                <TopicCard key={topic.id} topic={topic} icon={category.icon} />
              ))}
            </div>
          ) : (
            <p className="sx-muted">{t("math.soon")}</p>
          )}
        </section>
      ))}
    </div>
  );
}

export default function MathHomePage() {
  useCabinetHeader(t("math.title"), t("math.subtitle"));
  const { studentName } = useStudentCabinet() || {};
  const summary = useAsync(getMathSummary, []);
  const categories = useAsync(listMathCategories, []);

  if (summary.data?.enabled === false || isMathDisabled(summary.error) || isMathDisabled(categories.error)) {
    return (
      <div className="sx-page mx-page">
        <MathDisabled />
      </div>
    );
  }

  let top = null;
  if (summary.loading && !summary.data) {
    top = (
      <>
        <div className="mx-hero is-loading" aria-busy="true" />
        <div className="sx-kpis">
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
        </div>
      </>
    );
  } else if (summary.error) {
    top = <MathLoadError error={summary.error} onRetry={summary.reload} />;
  } else if (summary.data) {
    top = (
      <>
        <Hero summary={summary.data} name={firstName(studentName)} />
        <Stats summary={summary.data} />
        <div className="mx-two">
          <NextLessonCard lesson={summary.data.next_lesson} />
          <section className="sx-card mx-recent">
            <div className="sx-card-head">
              <h2>{t("math.recentTitle")}</h2>
            </div>
            {summary.data.recent?.length ? (
              <ul className="mx-lessons">
                {summary.data.recent.map((lesson) => (
                  <LessonRow key={lesson.id} lesson={lesson} showTopic />
                ))}
              </ul>
            ) : (
              <p className="sx-muted">{t("math.recentEmpty")}</p>
            )}
          </section>
        </div>
      </>
    );
  }

  return (
    <div className="sx-page mx-page">
      {top}
      <section className="mx-section">
        <h2 className="mx-section-title">{t("math.libraryTitle")}</h2>
        <Library categories={categories} />
      </section>
    </div>
  );
}
