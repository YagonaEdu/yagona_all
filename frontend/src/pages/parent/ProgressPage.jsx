import { useState } from "react";
import { useAsync } from "@/hooks/useAsync";
import { tr } from "@/i18n/studentText";
import { getProgress } from "@/services/parent";
import { formatDate, formatTime } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty, FxRing } from "@/pages/student/fx";
import { IconCheck, IconStar } from "@/pages/student/icons";
import { LoadError, useCabinetHeader } from "@/pages/student/parts";
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_TONES,
  firstName,
  percentTone,
  scoreText,
  useParentCabinet,
} from "./parts";

const LEGEND = ["present", "late", "absent", "excused"];

function AttendanceSummary({ stats }) {
  const came = stats.present + stats.late;
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Посещаемость")}</h2>
        <span className="sx-muted">{tr("за 3 месяца")}</span>
      </div>
      <div className="fx-progress">
        <FxRing value={stats.rate ?? 0} max={100} size={140} stroke={16} color="var(--fx-teal)">
          <strong>{stats.rate == null ? "—" : `${stats.rate}%`}</strong>
          <span>{tr("{p0} из {p1}", { p0: came, p1: came + stats.absent })}</span>
        </FxRing>
        <ul className="pc-legend">
          {LEGEND.map((key) => (
            <li key={key}>
              <span className={`pc-legend-dot is-${ATTENDANCE_TONES[key]}`} aria-hidden="true" />
              <span>{ATTENDANCE_LABELS[key]}</span>
              <b>{stats[key]}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function GradesSummary({ average, grades, weakTopics }) {
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Успеваемость")}</h2>
        <span className="sx-muted">{tr("за 3 месяца")}</span>
      </div>
      <div className="fx-progress">
        <FxRing value={average ?? 0} max={100} size={140} stroke={16}>
          <strong>{average == null ? "—" : `${average}%`}</strong>
          <span>{tr("средний результат")}</span>
        </FxRing>
        <div className="pc-summary-copy">
          <p>
            {grades.length
              ? tr("Проверено работ: {p0}", { p0: grades.length })
              : tr("Проверенных работ пока нет.")}
          </p>
          {weakTopics.length ? (
            <div className="pc-topics">
              <span className="sx-muted">{tr("Стоит повторить дома:")}</span>
              <ul>
                {weakTopics.map((topic) => (
                  <li key={topic} className="sx-badge is-amber is-plain">
                    {topic}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export default function ParentProgressPage() {
  const { child } = useParentCabinet();
  const progress = useAsync(() => getProgress(child.id), [child.id]);
  const [tab, setTab] = useState("grades");
  useCabinetHeader(tr("Оценки и посещаемость"), tr("Результаты: {p0}", { p0: firstName(child.full_name) }));

  if (progress.loading) {
    return (
      <div className="sx-page">
        <div className="fx-grid-2">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
        </div>
        <CardSkeleton lines={6} />
      </div>
    );
  }
  if (progress.error) return <LoadError error={progress.error} onRetry={progress.reload} />;
  const data = progress.data;

  return (
    <div className="sx-page">
      <div className="fx-grid-2">
        <GradesSummary average={data.average_percent} grades={data.grades} weakTopics={data.weak_topics || []} />
        <AttendanceSummary stats={data.attendance_stats} />
      </div>

      <div className="sx-tabs" role="tablist" aria-label={tr("Раздел")}>
        {[
          ["grades", tr("Оценки"), data.grades.length],
          ["attendance", tr("Посещаемость"), data.attendance.length],
        ].map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`sx-tab${tab === key ? " is-active" : ""}`}
            onClick={() => setTab(key)}
          >
            {label} · {count}
          </button>
        ))}
      </div>

      {tab === "grades" ? (
        <section className="sx-card sx-table-card">
          {data.grades.length ? (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead>
                  <tr>
                    <th>{tr("Дата")}</th>
                    <th>{tr("Работа")}</th>
                    <th>{tr("Курс")}</th>
                    <th>{tr("Оценка")}</th>
                    <th>{tr("Комментарий учителя")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.grades.map((row) => (
                    <tr key={row.id}>
                      <td className="pc-nowrap">{formatDate(row.graded_at)}</td>
                      <td>
                        <strong>{row.title}</strong>
                      </td>
                      <td>{row.course}</td>
                      <td>
                        <Badge tone={percentTone(row.percent)} plain>
                          {scoreText(row)}
                          {row.percent != null ? ` · ${row.percent}%` : ""}
                        </Badge>
                      </td>
                      <td className="pc-comment">
                        {row.feedback || "—"}
                        {row.feedback && row.graded_by ? <em> — {row.graded_by}</em> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <FxEmpty icon={IconStar} title={tr("Оценок пока нет")} body={tr("Оценки за домашние задания появятся здесь.")} />
          )}
        </section>
      ) : (
        <section className="sx-card sx-table-card">
          {data.attendance.length ? (
            <div className="sx-table-wrap">
              <table className="sx-table">
                <thead>
                  <tr>
                    <th>{tr("Дата")}</th>
                    <th>{tr("Курс")}</th>
                    <th>{tr("Тема урока")}</th>
                    <th>{tr("Отметка")}</th>
                    <th>{tr("Комментарий")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.attendance.map((row) => (
                    <tr key={row.lesson_id}>
                      <td className="pc-nowrap">
                        {formatDate(row.starts_at)} · {formatTime(row.starts_at)}
                      </td>
                      <td>
                        <strong>{row.course}</strong>
                        <p className="pc-cell-note">{row.group}</p>
                      </td>
                      <td>{row.topic || "—"}</td>
                      <td>
                        <Badge tone={ATTENDANCE_TONES[row.status] || "grey"}>{ATTENDANCE_LABELS[row.status] || row.status}</Badge>
                      </td>
                      <td className="pc-comment">{row.comment || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <FxEmpty icon={IconCheck} title={tr("Отметок пока нет")} body={tr("Отметки появятся после первых уроков.")} />
          )}
        </section>
      )}
    </div>
  );
}
