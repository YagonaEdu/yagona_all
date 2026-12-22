import { Link } from "react-router-dom";
import { Skeleton } from "@/components/ui";
import { useAsync } from "@/hooks/useAsync";
import { formatDateTime } from "@/i18n";
import { tr } from "@/i18n/studentText";
import { getOverview } from "@/services/parent";
import { formatDate, formatDayLong, formatTime, pluralRu, sameDay } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty, Kpi, KpiSkeleton, deadlineBadge } from "@/pages/student/fx";
import { LoadError } from "@/pages/student/parts";
import {
  IconCalendar,
  IconCheck,
  IconHomework,
  IconStar,
  IconText,
  IconWallet,
} from "@/pages/student/icons";
import {
  ATTENDANCE_LABELS,
  ATTENDANCE_TONES,
  HOMEWORK_LABELS,
  HOMEWORK_TONES,
  debtText,
  firstName,
  hasDebt,
  percentTone,
  scoreText,
  useParentCabinet,
} from "./parts";

const DAY = 86400000;

function Hero({ parentName, child, nextLesson }) {
  const now = Date.now();
  const date = formatDayLong(now);
  const groups = child.groups || [];
  const courses = groups.map((group) => group.course).filter(Boolean);
  return (
    <section className="fx-hero">
      <div className="fx-hero-copy">
        <span className="fx-hero-date">{date.charAt(0).toUpperCase() + date.slice(1)}</span>
        <h2>{tr("Здравствуйте, {p0}!", { p0: firstName(parentName) })}</h2>
        <p>
          {groups.length
            ? tr("{p0} учится: {p1}.", { p0: firstName(child.full_name), p1: [...new Set(courses)].join(", ") })
            : tr("{p0} пока не записан в группу.", { p0: firstName(child.full_name) })}
          {nextLesson
            ? tr(" Следующий урок — {p0} в {p1}.", { p0: formatDayLong(nextLesson.starts_at), p1: formatTime(nextLesson.starts_at) })
            : ""}
        </p>
        <div className="fx-hero-actions">
          <Link to="/parent/schedule" className="sx-btn sx-btn-teal sx-btn-sm">
            <IconCalendar size={16} />
            {tr("Расписание")}
          </Link>
          <Link to="/parent/progress" className="sx-btn sx-btn-ghost-light sx-btn-sm">
            {tr("Оценки и посещаемость")}
          </Link>
        </div>
      </div>
      <div className="fx-hero-art" aria-hidden="true">
        <img className="fx-hero-arch" src="/student/hero-arch.svg" alt="" width="170" height="210" />
        <img className="fx-hero-emblem" src="/student/hero-emblem.svg" alt="" width="110" height="110" />
      </div>
    </section>
  );
}

function PaymentCard({ debt }) {
  if (!hasDebt(debt)) {
    return (
      <section className="sx-card fx-pay">
        <div className="sx-card-head">
          <h2>{tr("Оплата")}</h2>
          <Badge tone="teal">{tr("Всё оплачено")}</Badge>
        </div>
        <FxEmpty icon={IconWallet} title={tr("Задолженностей нет")} body={tr("Новые счета появятся здесь.")} />
        <Link to="/parent/payments" className="sx-btn sx-btn-outline">
          {tr("История платежей")}
        </Link>
      </section>
    );
  }
  const days = debt.due_at ? Math.ceil((new Date(debt.due_at).getTime() - Date.now()) / DAY) : null;
  const due =
    debt.overdue || (days != null && days < 0)
      ? { tone: "red", label: tr("Просрочено") }
      : days === 0
        ? { tone: "red", label: tr("Сегодня") }
        : days != null
          ? { tone: days <= 5 ? "amber" : "teal", label: tr("Через {p0}", { p0: pluralRu(days, [tr("день"), tr("дня"), tr("дней")]) }) }
          : { tone: "amber", label: tr("К оплате") };
  const [amount, currency] = debtText(debt).split(/ (?=[^ ]+$)/);
  return (
    <section className="sx-card fx-pay">
      <div className="sx-card-head fx-pay-head">
        <h2>{tr("Оплата")}</h2>
        <Badge tone={due.tone}>{due.label}</Badge>
      </div>
      <div>
        <p className="sx-muted">
          {tr("К оплате")}
          {debt.due_at ? ` · ${tr("до {p0}", { p0: formatDate(debt.due_at) })}` : ""}
        </p>
        <p className="fx-pay-amount">
          {amount} <small>{currency}</small>
        </p>
      </div>
      <p className="sx-muted pc-pay-hint">{tr("Оплатить можно в кассе центра — платёж появится в истории автоматически.")}</p>
      <Link to="/parent/payments" className="sx-btn sx-btn-primary">
        <IconWallet size={18} />
        {tr("Счета и платежи")}
      </Link>
    </section>
  );
}

/* The weekly summary already names the topics to practise; the full list is on «Оценки». */
function ReportCard({ text }) {
  return (
    <section className="sx-card pc-report">
      <div className="sx-card-head">
        <h2>{tr("Итоги недели")}</h2>
        <span className="sx-muted">{tr("за 7 дней")}</span>
      </div>
      <p className="pc-report-text">{text}</p>
    </section>
  );
}

function LessonsCard({ lessons }) {
  const now = Date.now();
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Ближайшие уроки")}</h2>
        <Link to="/parent/schedule" className="sx-link">
          {tr("Всё расписание →")}
        </Link>
      </div>
      {lessons.length ? (
        <ul className="sx-rows">
          {lessons.map((lesson) => (
            <li key={lesson.id}>
              <div className={`sx-row${lesson.status === "cancelled" ? " pc-cancelled" : ""}`}>
                <span className="sx-row-icon is-teal">
                  <IconCalendar size={18} />
                </span>
                <span className="sx-row-copy">
                  <strong>{lesson.course || lesson.group}</strong>
                  <span>{[lesson.topic, lesson.teacher, lesson.room && tr("Кабинет {p0}", { p0: lesson.room })].filter(Boolean).join(" · ")}</span>
                </span>
                {lesson.status === "cancelled" ? (
                  <Badge tone="red">{tr("Отменён")}</Badge>
                ) : (
                  <Badge tone="blue" plain>
                    {sameDay(lesson.starts_at, now) ? tr("Сегодня") : formatDate(lesson.starts_at).slice(0, 5)} {formatTime(lesson.starts_at)}
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <FxEmpty icon={IconCalendar} title={tr("Ближайших уроков нет")} body={tr("Уроки на 2 недели вперёд появятся здесь.")} />
      )}
    </section>
  );
}

function HomeworkCard({ rows }) {
  const now = Date.now();
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Нужно сдать")}</h2>
        <Link to="/parent/homework" className="sx-link">
          {tr("Все задания →")}
        </Link>
      </div>
      {rows.length ? (
        <ul className="sx-rows">
          {rows.map((item) => {
            const badge = item.state === "todo" ? deadlineBadge(item, now) : { tone: HOMEWORK_TONES[item.state], label: HOMEWORK_LABELS[item.state] };
            return (
              <li key={item.id}>
                <Link to="/parent/homework" className="sx-row">
                  <span className={`sx-row-icon is-${badge.tone === "red" ? "red" : "violet"}`}>
                    <IconHomework size={18} />
                  </span>
                  <span className="sx-row-copy">
                    <strong>{item.title}</strong>
                    <span>
                      {item.course}
                      {item.due_at ? tr(" · до {p0}", { p0: formatDateTime(item.due_at, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) }) : ""}
                    </span>
                  </span>
                  <Badge tone={badge.tone}>{badge.label}</Badge>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <FxEmpty icon={IconCheck} title={tr("Все задания сданы")} body={tr("Новые задания от преподавателя появятся здесь.")} />
      )}
    </section>
  );
}

function GradesCard({ grades }) {
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Последние оценки")}</h2>
        <Link to="/parent/progress" className="sx-link">
          {tr("Все →")}
        </Link>
      </div>
      {grades.length ? (
        <ul className="pc-grades">
          {grades.map((row) => (
            <li key={row.id}>
              <div className="pc-grade-top">
                <span className="sx-row-copy">
                  <strong>{row.title}</strong>
                  <span>
                    {row.course} · {formatDate(row.graded_at)}
                  </span>
                </span>
                <Badge tone={percentTone(row.percent)} plain>
                  {scoreText(row)}
                </Badge>
              </div>
              {row.feedback ? (
                <p className="pc-feedback">
                  <IconText size={14} />
                  <span>
                    {row.feedback}
                    {row.graded_by ? <em> — {row.graded_by}</em> : null}
                  </span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <FxEmpty icon={IconStar} title={tr("Оценок пока нет")} body={tr("Оценки за домашние задания появятся здесь.")} />
      )}
    </section>
  );
}

function AttendanceCard({ rows }) {
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Посещаемость")}</h2>
        <Link to="/parent/progress" className="sx-link">
          {tr("Подробнее →")}
        </Link>
      </div>
      {rows.length ? (
        <ul className="sx-rows">
          {rows.map((row) => (
            <li key={row.lesson_id}>
              <div className="sx-row">
                <span className={`sx-row-icon is-${ATTENDANCE_TONES[row.status] === "red" ? "red" : "teal"}`}>
                  <IconCheck size={18} />
                </span>
                <span className="sx-row-copy">
                  <strong>{row.course || row.group}</strong>
                  <span>
                    {formatDate(row.starts_at)} {formatTime(row.starts_at)}
                    {row.comment ? ` · ${row.comment}` : ""}
                  </span>
                </span>
                <Badge tone={ATTENDANCE_TONES[row.status] || "grey"}>{ATTENDANCE_LABELS[row.status] || row.status}</Badge>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <FxEmpty icon={IconCheck} title={tr("Отметок пока нет")} body={tr("Отметки появятся после первых уроков.")} />
      )}
    </section>
  );
}

export default function ParentHomePage() {
  const { child, parentName } = useParentCabinet();
  const overview = useAsync(() => getOverview(child.id), [child.id]);

  if (overview.loading) {
    return (
      <div className="sx-page">
        <div className="fx-home-top">
          <div className="fx-hero">
            <div className="fx-hero-copy">
              <Skeleton width={140} height={22} radius={11} />
              <Skeleton width="60%" height={32} />
              <Skeleton width="80%" height={16} />
            </div>
          </div>
          <CardSkeleton lines={4} />
        </div>
        <div className="sx-kpis">
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
        </div>
      </div>
    );
  }
  if (overview.error) return <LoadError error={overview.error} onRetry={overview.reload} />;

  const data = overview.data;
  const stats = data.stats;
  const attendance = stats.attendance;
  const due = stats.homework_todo + stats.homework_overdue;

  return (
    <div className="sx-page">
      <div className="fx-home-top">
        <Hero parentName={parentName} child={data} nextLesson={data.next_lessons.find((lesson) => lesson.status !== "cancelled")} />
        <PaymentCard debt={stats.debt} />
      </div>

      <div className="sx-kpis">
        <Kpi
          icon={IconCheck}
          tone="teal"
          label={tr("Посещаемость")}
          value={attendance.rate == null ? "—" : `${attendance.rate}%`}
          note={
            attendance.rate != null
              ? tr("{p0} из {p1} уроков за 30 дней", {
                  p0: attendance.present + attendance.late,
                  p1: attendance.present + attendance.late + attendance.absent,
                })
              : tr("Отметок пока нет")
          }
          tag={attendance.absent ? tr("Пропусков: {p0}", { p0: attendance.absent }) : null}
          tagTone="red"
          to="/parent/progress"
        />
        <Kpi
          icon={IconStar}
          tone="blue"
          label={tr("Средний результат")}
          value={stats.average_percent == null ? "—" : `${stats.average_percent}%`}
          note={stats.graded_count ? tr("по {p0} оценкам за 3 месяца", { p0: stats.graded_count }) : tr("Оценок пока нет")}
          to="/parent/progress"
        />
        <Kpi
          icon={IconHomework}
          tone="violet"
          label={tr("Домашние задания")}
          value={due}
          note={due ? tr("ждут сдачи") : tr("Все задания сданы")}
          tag={stats.homework_overdue ? tr("Просрочено: {p0}", { p0: stats.homework_overdue }) : null}
          tagTone="red"
          to="/parent/homework"
        />
        <Kpi
          icon={IconWallet}
          tone="amber"
          label={tr("К оплате")}
          value={hasDebt(stats.debt) ? debtText(stats.debt) : "0"}
          note={hasDebt(stats.debt) && stats.debt.due_at ? tr("до {p0}", { p0: formatDate(stats.debt.due_at) }) : tr("Задолженностей нет")}
          to="/parent/payments"
        />
      </div>

      <ReportCard text={data.weekly_report} />

      <div className="fx-grid-2">
        <LessonsCard lessons={data.next_lessons} />
        <HomeworkCard rows={data.homework_due} />
      </div>

      <div className="fx-grid-2">
        <GradesCard grades={data.recent_grades} />
        <AttendanceCard rows={data.recent_attendance} />
      </div>
    </div>
  );
}
