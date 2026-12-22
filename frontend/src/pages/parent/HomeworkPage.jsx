import { useState } from "react";
import { useAsync } from "@/hooks/useAsync";
import { formatDateTime } from "@/i18n";
import { tr } from "@/i18n/studentText";
import { listHomework } from "@/services/parent";
import { formatDate } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty } from "@/pages/student/fx";
import { IconHomework } from "@/pages/student/icons";
import { LoadError, useCabinetHeader } from "@/pages/student/parts";
import { HOMEWORK_LABELS, HOMEWORK_TONES, firstName, percentTone, scoreText, useParentCabinet } from "./parts";

const TABS = [
  ["due", tr("Нужно сдать"), (row) => ["todo", "returned", "overdue"].includes(row.state)],
  ["review", tr("На проверке"), (row) => row.state === "submitted"],
  ["graded", tr("Проверено"), (row) => row.state === "graded"],
  ["all", tr("Все"), () => true],
];

function dueText(row) {
  if (!row.due_at) return tr("Без срока");
  return tr("до {p0}", { p0: formatDateTime(row.due_at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) });
}

export default function ParentHomeworkPage() {
  const { child } = useParentCabinet();
  const rows = useAsync(() => listHomework(child.id), [child.id]);
  const [tab, setTab] = useState("due");
  useCabinetHeader(tr("Домашние задания"), tr("Задания: {p0}", { p0: firstName(child.full_name) }));

  if (rows.loading) return <CardSkeleton lines={6} />;
  if (rows.error) return <LoadError error={rows.error} onRetry={rows.reload} />;

  const all = rows.data;
  const current = TABS.find(([key]) => key === tab);
  const visible = all.filter(current[2]);

  return (
    <div className="sx-page">
      <div className="sx-tabs" role="tablist" aria-label={tr("Статус заданий")}>
        {TABS.map(([key, label, test]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`sx-tab${tab === key ? " is-active" : ""}`}
            onClick={() => setTab(key)}
          >
            {label} · {all.filter(test).length}
          </button>
        ))}
      </div>

      <section className="sx-card sx-table-card">
        {visible.length ? (
          <div className="sx-table-wrap">
            <table className="sx-table">
              <thead>
                <tr>
                  <th>{tr("Задание")}</th>
                  <th>{tr("Курс")}</th>
                  <th>{tr("Срок")}</th>
                  <th>{tr("Статус")}</th>
                  <th>{tr("Оценка")}</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.title}</strong>
                      {row.feedback ? <p className="pc-cell-note">{tr("Учитель: {p0}", { p0: row.feedback })}</p> : null}
                    </td>
                    <td>{row.course}</td>
                    <td className="pc-nowrap">{dueText(row)}</td>
                    <td>
                      <Badge tone={HOMEWORK_TONES[row.state]}>{HOMEWORK_LABELS[row.state]}</Badge>
                      {row.submitted_at && row.state !== "graded" ? (
                        <p className="pc-cell-note">{tr("Сдано {p0}", { p0: formatDate(row.submitted_at) })}</p>
                      ) : null}
                    </td>
                    <td>
                      {row.state === "graded" ? (
                        <Badge tone={percentTone(row.max_score ? Math.round((row.score * 100) / row.max_score) : null)} plain>
                          {scoreText(row)}
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <FxEmpty
            icon={IconHomework}
            title={tab === "due" ? tr("Все задания сданы") : tr("Здесь пока пусто")}
            body={tab === "due" ? tr("Новые задания от преподавателя появятся здесь.") : null}
          />
        )}
      </section>
    </div>
  );
}
