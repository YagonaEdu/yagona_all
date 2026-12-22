import { useState } from "react";
import { useAsync } from "@/hooks/useAsync";
import { tr } from "@/i18n/studentText";
import { listParentNotifications } from "@/services/parent";
import { formatWhen } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty } from "@/pages/student/fx";
import { IconBell } from "@/pages/student/icons";
import { LoadError, NOTIFICATION_CATEGORY_LABELS, relativeTime, useCabinetHeader } from "@/pages/student/parts";
import { firstName, useParentCabinet } from "./parts";

const TONES = { payment: "amber", attendance: "teal", schedule: "blue", announcement: "violet" };

export default function ParentNotificationsPage() {
  const { children } = useParentCabinet();
  const notes = useAsync(listParentNotifications);
  const [openId, setOpenId] = useState("");
  const [now] = useState(() => Date.now());
  useCabinetHeader(tr("Уведомления"), tr("Сообщения учебного центра"));

  if (notes.loading) return <CardSkeleton lines={6} />;
  if (notes.error) return <LoadError error={notes.error} onRetry={notes.reload} />;
  const items = notes.data;
  const many = children.length > 1;

  return (
    <div className="sx-page">
      <section className="sx-card fn-card">
        {items.length ? (
          <ul className="fn-list">
            {items.map((item) => {
              const important = item.priority === "important" || item.priority === "critical";
              const open = openId === item.id;
              return (
                <li key={item.id} className={`fn-item${important ? ` is-${item.priority}` : ""}`}>
                  <button type="button" className="fn-main" aria-expanded={open} onClick={() => setOpenId(open ? "" : item.id)}>
                    <span className={`fn-icon is-${TONES[item.category] || "blue"}`}>
                      <IconBell size={20} />
                    </span>
                    <span className="fn-body">
                      <span className="fn-top">
                        <span className="fn-kind">{NOTIFICATION_CATEGORY_LABELS[item.category] || tr("Уведомление")}</span>
                        {many ? <Badge tone="grey" plain>{firstName(item.student)}</Badge> : null}
                        {important ? (
                          <Badge tone={item.priority === "critical" ? "red" : "amber"}>
                            {item.priority === "critical" ? tr("Срочно") : tr("Важно")}
                          </Badge>
                        ) : null}
                        <time dateTime={item.created_at} title={formatWhen(item.created_at)}>
                          {relativeTime(item.created_at, now)}
                        </time>
                      </span>
                      <strong className="fn-title">{item.title}</strong>
                      <span className={`fn-msg${open ? " is-open" : ""}`}>{item.message}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <FxEmpty icon={IconBell} title={tr("Уведомлений пока нет")} body={tr("Сообщения центра для вашего ребёнка появятся здесь.")} />
        )}
      </section>
    </div>
  );
}
