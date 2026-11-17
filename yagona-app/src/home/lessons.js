import { formatClock, formatDayMonth, isOnlineRoom, isSameDay, staffName, staffPhone, startOfDay } from "./formatters";

// Flattens the student's lessons from the home sources into display rows.
export function myLessons(sources) {
  if (!sources) return [];
  const ids = new Set(
    (sources.enrollments || [])
      .filter((item) => item.status === "active" || !item.status)
      .map((item) => item.group),
  );
  const groups = new Map((sources.groups || []).map((item) => [item.id, item]));
  const courses = new Map((sources.courses || []).map((item) => [item.id, item]));
  const rooms = new Map((sources.rooms || []).map((item) => [item.id, item]));
  const staff = new Map((sources.staff || []).map((item) => [item.id, item]));
  const marks = sources.attendanceByLesson || {};
  const groupOrder = [...ids];

  return (sources.lessons || [])
    .filter((lesson) => ids.has(lesson.group))
    .map((lesson) => {
      const group = groups.get(lesson.group);
      const course = group ? courses.get(group.course) : null;
      const room = rooms.get(lesson.room);
      const teacher = staff.get(lesson.teacher);
      return {
        id: lesson.id,
        groupId: lesson.group,
        courseName: course?.name || group?.name || "",
        groupName: group?.name || "",
        topic: lesson.topic || "",
        roomName: room?.name || lesson.room_name || "",
        online: isOnlineRoom(room?.name),
        teacherName: staffName(teacher) || lesson.teacher_name || "",
        teacherPhone: staffPhone(teacher),
        startsAt: new Date(lesson.starts_at),
        endsAt: new Date(lesson.ends_at),
        status: lesson.status,
        cancelled: lesson.status === "cancelled",
        attendance: marks[lesson.id] || null,
        colorIndex: Math.max(0, groupOrder.indexOf(lesson.group)),
      };
    })
    .sort((a, b) => a.startsAt - b.startsAt);
}

export const LESSON_COLORS = ["teal", "blue", "amber", "navy"];

export function lessonsOn(lessons, day) {
  return lessons.filter((lesson) => isSameDay(lesson.startsAt, day));
}

// Short status pill for a lesson card: «Был», «через 1:20», «Идёт», «Отменён».
export function lessonBadge(lesson, now, t) {
  if (lesson.cancelled) return { label: t("lessonCancelledShort"), tone: "red" };
  if (lesson.attendance === "absent") return { label: t("attAbsent"), tone: "red" };
  if (lesson.attendance === "excused") return { label: t("attExcused"), tone: "amber" };
  if (lesson.endsAt <= now) return { label: lesson.attendance ? t("attPresent") : t("lessonDone"), tone: "teal" };
  if (lesson.startsAt <= now) return { label: t("now"), tone: "blue" };
  const minutes = Math.round((lesson.startsAt - now) / 60000);
  if (isSameDay(lesson.startsAt, now) && minutes < 360) {
    const h = Math.floor(minutes / 60);
    const m = String(minutes % 60).padStart(2, "0");
    return { label: t("inTime", { time: h ? `${h}:${m}` : `${minutes} ${t("minShort")}` }), tone: "blue" };
  }
  return { label: lesson.startsAt.getHours() >= 17 ? t("evening") : formatClock(lesson.startsAt), tone: "amber" };
}

// «до 20:00» today, «завтра», «через 3 дня», or a date.
export function dueLabel(date, now, t, language) {
  if (!date) return { label: t("noDeadline"), tone: "gray" };
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
  if (date < now) return { label: t("overdue"), tone: "red" };
  if (days === 0) return { label: t("dueToday", { time: formatClock(date) }), tone: "amber" };
  if (days === 1) return { label: t("tomorrow"), tone: "blue" };
  // Red is kept for overdue only, so it still means something.
  if (days < 7) return { label: t("inDays", { count: days }), tone: "blue" };
  return { label: formatDayMonth(date, language), tone: "gray" };
}
