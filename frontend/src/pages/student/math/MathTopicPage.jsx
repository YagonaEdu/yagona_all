/* One topic: its lessons in order with status, minutes and best quiz score. */
import { useParams } from "react-router-dom";
import { t } from "@/i18n";
import { useAsync } from "@/hooks/useAsync";
import { useCabinetHeader } from "../parts";
import { CardSkeleton, FxEmpty } from "../fx";
import { IconMath } from "./mathIcons";
import { getMathTopic } from "./mathApi";
import { BackToMath, LessonRow, MathLoadError, ProgressBar, percent } from "./mathParts";
import MathText from "./MathText";

export default function MathTopicPage() {
  const { slug } = useParams();
  const topic = useAsync(() => getMathTopic(slug), [slug]);
  const data = topic.data;
  useCabinetHeader(data?.title || t("math.title"), data?.category_title || t("math.subtitle"));

  if (topic.loading && !data) {
    return (
      <div className="sx-page mx-page">
        <BackToMath />
        <CardSkeleton lines={2} />
        <CardSkeleton lines={5} />
      </div>
    );
  }
  if (topic.error) {
    return (
      <div className="sx-page mx-page">
        <BackToMath />
        <MathLoadError error={topic.error} onRetry={topic.reload} />
      </div>
    );
  }
  if (!data) return null;

  const total = data.lessons_total || data.lessons?.length || 0;
  const done = data.lessons_completed || 0;
  return (
    <div className="sx-page mx-page">
      <BackToMath />
      <section className="sx-card mx-topic-head">
        {data.category_title ? <span className="mx-kicker">{data.category_title}</span> : null}
        <h2>
          <MathText text={data.title} inline />
        </h2>
        {data.description ? <MathText text={data.description} className="mx-lead" /> : null}
        {total ? (
          <div className="mx-topic-progress is-wide">
            <span>
              {t("math.topicDone", { done, total })}
              <b>{percent(done, total)}%</b>
            </span>
            <ProgressBar value={percent(done, total)} label={data.title} />
          </div>
        ) : null}
      </section>

      {data.lessons?.length ? (
        <ol className="mx-lessons is-numbered">
          {data.lessons.map((lesson, index) => (
            <LessonRow key={lesson.id} lesson={lesson} index={index} />
          ))}
        </ol>
      ) : (
        <FxEmpty icon={IconMath} title={t("math.noLessons")} />
      )}
    </div>
  );
}
