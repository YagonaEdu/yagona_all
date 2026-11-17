/* Shared pieces of the student maths pages (styles: student-math.css). */
import { Link } from "react-router-dom";
import { t } from "@/i18n";
import "@/styles/student-math.css";
import { Badge, FxEmpty } from "../fx";
import { LoadError } from "../parts";
import { IconCheck, IconChevronRight, IconClock } from "../icons";
import { CATEGORY_ICONS, IconMath, IconPlay } from "./mathIcons";
import { isMathDisabled } from "./mathApi";
import MathText from "./MathText";

export const MATH_ROOT = "/student/math";
export const topicPath = (slug) => `${MATH_ROOT}/topics/${slug}`;
export const lessonPath = (slug) => `${MATH_ROOT}/lessons/${slug}`;

const STATUS = {
  not_started: { tone: "grey", key: "math.statusNotStarted" },
  in_progress: { tone: "amber", key: "math.statusInProgress" },
  completed: { tone: "teal", key: "math.statusCompleted" },
};

export function statusOf(progress) {
  return STATUS[progress?.status] ? progress.status : "not_started";
}

export function StatusBadge({ progress }) {
  const item = STATUS[statusOf(progress)];
  return <Badge tone={item.tone}>{t(item.key)}</Badge>;
}

/** 3725 s → «1 ч 2 мин», 300 s → «5 мин». */
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round((seconds || 0) / 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? t("math.hoursMinutes", { h, m }) : t("math.minutesOnly", { m });
}

export function percent(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function CategoryIcon({ name, size = 22 }) {
  const Icon = CATEGORY_ICONS[name] || IconMath;
  return <Icon size={size} />;
}

export function ProgressBar({ value, tone = "teal", label }) {
  const pct = Math.max(0, Math.min(100, value || 0));
  return (
    <div
      className={`sx-bar is-${tone}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
    >
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Not enabled / not found / other errors: one place decides what a failed load shows. */
export function MathLoadError({ error, onRetry }) {
  if (isMathDisabled(error)) return <MathDisabled />;
  if (error?.status === 404) return <FxEmpty icon={IconMath} title={t("math.notFound")} action={<BackToMath />} />;
  return <LoadError error={error} onRetry={onRetry} />;
}

export function MathDisabled() {
  return (
    <div className="mx-disabled">
      <FxEmpty icon={IconMath} title={t("math.disabledTitle")} body={t("math.disabledBody")} />
    </div>
  );
}

export function BackToMath({ to = MATH_ROOT, label }) {
  return (
    <Link to={to} className="mx-back">
      <span aria-hidden="true">←</span>
      {label || t("math.backToMath")}
    </Link>
  );
}

/** One lesson as a row: status mark, title, topic/minutes, status chip. */
export function LessonRow({ lesson, index, showTopic = false }) {
  const status = statusOf(lesson.progress);
  const best = lesson.progress?.best_quiz_score;
  return (
    <li>
      <Link to={lessonPath(lesson.slug)} className={`mx-lesson is-${status}`}>
        <span className="mx-lesson-mark" aria-hidden="true">
          {status === "completed" ? <IconCheck size={18} /> : index != null ? index + 1 : <IconPlay size={16} />}
        </span>
        <span className="mx-lesson-copy">
          <strong>
            <MathText text={lesson.title} inline />
          </strong>
          <span className="mx-lesson-meta">
            {showTopic && lesson.topic_title ? <span>{lesson.topic_title}</span> : null}
            <span>
              <IconClock size={14} /> {t("math.minutes", { count: lesson.minutes || 0 })}
            </span>
            {best != null ? <span>{t("math.bestScore", { score: best })}</span> : null}
          </span>
        </span>
        <span className="mx-lesson-end">
          <StatusBadge progress={lesson.progress} />
          <IconChevronRight size={18} />
        </span>
      </Link>
    </li>
  );
}

/** Topic tile on the dashboard; topics without lessons show «Скоро» and are not links. */
export function TopicCard({ topic, icon }) {
  const total = topic.lessons_total || 0;
  const done = topic.lessons_completed || 0;
  const body = (
    <>
      <div className="mx-topic-top">
        <span className="mx-tile is-small" aria-hidden="true">
          <CategoryIcon name={icon} size={18} />
        </span>
        {total === 0 ? (
          <Badge tone="grey" plain>
            {t("math.soon")}
          </Badge>
        ) : done >= total ? (
          <Badge tone="teal">{t("math.statusCompleted")}</Badge>
        ) : (
          <span className="mx-topic-count">{t("math.lessonsCount", { count: total })}</span>
        )}
      </div>
      <strong className="mx-topic-title">
        <MathText text={topic.title} inline />
      </strong>
      {topic.description ? (
        <p className="mx-topic-desc">
          <MathText text={topic.description} inline />
        </p>
      ) : null}
      {total > 0 ? (
        <div className="mx-topic-progress">
          <span>{t("math.topicDone", { done, total })}</span>
          <ProgressBar value={percent(done, total)} label={topic.title} />
        </div>
      ) : null}
    </>
  );
  return total > 0 ? (
    <Link to={topicPath(topic.slug)} className="mx-topic">
      {body}
    </Link>
  ) : (
    <div className="mx-topic is-soon" aria-disabled="true">
      {body}
    </div>
  );
}
