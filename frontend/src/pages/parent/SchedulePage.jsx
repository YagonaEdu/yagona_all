import { useMemo, useState } from "react";
import { useAsync } from "@/hooks/useAsync";
import { tr } from "@/i18n/studentText";
import { listSchedule } from "@/services/parent";
import { formatDate, formatDayLong, formatTime, sameDay, shiftDays, startOfWeek } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty } from "@/pages/student/fx";
import { IconCalendar, IconChevronLeft, IconChevronRight } from "@/pages/student/icons";
import { LoadError, useCabinetHeader } from "@/pages/student/parts";
import { ATTENDANCE_LABELS, ATTENDANCE_TONES, firstName, useParentCabinet } from "./parts";

function minutes(a, b) {
  return Math.round((new Date(b) - new Date(a)) / 60000);
}

function LessonRow({ lesson, now }) {
  const cancelled = lesson.status === "cancelled";
  const past = new Date(lesson.ends_at).getTime() < now;
  let badge = null;
  if (cancelled) badge = <Badge tone="red">{tr("Отменён")}</Badge>;
  else if (lesson.attendance) {
    badge = <Badge tone={ATTENDANCE_TONES[lesson.attendance]}>{ATTENDANCE_LABELS[lesson.attendance]}</Badge>;
  } else if (past) badge = <Badge tone="grey">{tr("Прошёл")}</Badge>;
  else if (new Date(lesson.starts_at).getTime() <= now) badge = <Badge tone="teal">{tr("Идёт сейчас")}</Badge>;

  return (
    <li className={`sx-lesson is-teal${past || cancelled ? " is-past" : ""}`}>
      <span className="sx-lesson-bar" aria-hidden="true" />
      <span className="sx-lesson-time">
        <strong>
          {formatTime(lesson.starts_at)} – {formatTime(lesson.ends_at)}
        </strong>
        <span>
          {minutes(lesson.starts_at, lesson.ends_at)} {tr("мин")}
        </span>
      </span>
      <span className="sx-lesson-copy">
        <strong>
          {lesson.course}
          {lesson.group ? ` · ${lesson.group}` : ""}
        </strong>
        <span>
          {[lesson.topic, lesson.teacher, lesson.room && tr("Кабинет {p0}", { p0: lesson.room })].filter(Boolean).join(" · ") ||
            tr("Детали уточняются")}
        </span>
      </span>
      {badge}
    </li>
  );
}

export default function ParentSchedulePage() {
  const { child } = useParentCabinet();
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const end = useMemo(() => shiftDays(week, 7), [week]);
  const lessons = useAsync(() => listSchedule(child.id, week, end), [child.id, week.getTime()]);
  const now = Date.now();
  useCabinetHeader(tr("Расписание"), tr("Уроки: {p0}", { p0: firstName(child.full_name) }));

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => shiftDays(week, index)), [week]);
  const thisWeek = sameDay(week, startOfWeek(new Date()));

  return (
    <div className="sx-page">
      <div className="pc-weekbar">
        <div className="pc-weeknav">
          <button type="button" className="sx-btn sx-btn-outline sx-btn-sm" aria-label={tr("Предыдущая неделя")} onClick={() => setWeek(shiftDays(week, -7))}>
            <IconChevronLeft size={16} />
          </button>
          <strong>
            {formatDate(week).slice(0, 5)} – {formatDate(shiftDays(week, 6))}
          </strong>
          <button type="button" className="sx-btn sx-btn-outline sx-btn-sm" aria-label={tr("Следующая неделя")} onClick={() => setWeek(shiftDays(week, 7))}>
            <IconChevronRight size={16} />
          </button>
        </div>
        {thisWeek ? null : (
          <button type="button" className="sx-btn sx-btn-soft sx-btn-sm" onClick={() => setWeek(startOfWeek(new Date()))}>
            {tr("Текущая неделя")}
          </button>
        )}
      </div>

      {lessons.loading ? (
        <CardSkeleton lines={6} />
      ) : lessons.error ? (
        <LoadError error={lessons.error} onRetry={lessons.reload} />
      ) : !lessons.data.length ? (
        <section className="sx-card">
          <FxEmpty icon={IconCalendar} title={tr("На этой неделе уроков нет")} body={tr("Переключите неделю стрелками выше.")} />
        </section>
      ) : (
        <div className="pc-days">
          {days.map((day) => {
            const items = lessons.data.filter((lesson) => sameDay(lesson.starts_at, day));
            if (!items.length) return null;
            const label = formatDayLong(day);
            return (
              <section key={day.toISOString()} className={`sx-card pc-day${sameDay(day, now) ? " is-today" : ""}`}>
                <div className="sx-card-head">
                  <h2>{label.charAt(0).toUpperCase() + label.slice(1)}</h2>
                  {sameDay(day, now) ? <Badge tone="teal">{tr("Сегодня")}</Badge> : null}
                </div>
                <ul className="sx-lessons">
                  {items.map((lesson) => (
                    <LessonRow key={lesson.id} lesson={lesson} now={now} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
