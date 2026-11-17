// Teacher cabinet: loading and shaping data from the backend.
// Everything here comes from the server; there is no demo data for teachers.
import { api, unwrapList } from "../api";

const PAGE = 500;
const MAX_PAGES = 6;

// Reads a whole list, following `next` pages (the server caps a page at 500 rows).
export async function getAll(path) {
  const sep = path.includes("?") ? "&" : "?";
  const items = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const payload = await api.get(`${path}${sep}page_size=${PAGE}&page=${page}`);
    items.push(...unwrapList(payload));
    if (!payload || Array.isArray(payload) || !payload.next) break;
  }
  return items;
}

export function dayStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

// Attendance opens 30 minutes before a lesson; earlier it is too easy to mark the wrong day.
export const EARLY_MARK_MS = 30 * 60000;
export function tooEarlyToMark(startsAt, now = new Date()) {
  return startsAt && new Date(startsAt) - now > EARLY_MARK_MS;
}

// Present, late and excused all count as "came" — same rule as the server's dashboard.
export const CAME = ["present", "late", "excused"];

export function attendancePct(marks) {
  if (!marks.length) return null;
  const came = marks.filter((m) => CAME.includes(m.status)).length;
  return Math.round((came / marks.length) * 100);
}

export async function loadTeacher() {
  const now = new Date();
  const from = addDays(dayStart(now), -7).toISOString();
  const to = addDays(dayStart(now), 8).toISOString();

  const [me, dashboard, groups, lessons, homeworks, submitted, late, students, enrollments, rules, courses, marks, graded] =
    await Promise.all([
      api.get("/me", { tenant: false }).catch(() => null),
      api.get("/teacher/dashboard").catch(() => null),
      getAll("/groups?status=active"),
      getAll(
        `/lessons?starts_at_from=${encodeURIComponent(from)}&starts_at_to=${encodeURIComponent(to)}&ordering=starts_at`,
      ),
      getAll("/homeworks?ordering=-created_at"),
      getAll("/homework-submissions?status=submitted&ordering=submitted_at"),
      getAll("/homework-submissions?status=late&ordering=submitted_at"),
      getAll("/students"),
      getAll("/enrollments?status=active"),
      getAll("/schedule-rules?is_active=true").catch(() => []),
      getAll("/courses").catch(() => []),
      // All marks of the teacher's lessons: which lessons still need a mark,
      // attendance per student, absences in a row, the month calendar.
      getAll("/attendance").catch(() => []),
      getAll("/homework-submissions?status=graded").catch(() => []),
    ]);

  return {
    me,
    dashboard,
    groups,
    lessons,
    homeworks,
    queue: [...late, ...submitted],
    students,
    enrollments,
    marks,
    graded,
    rules,
    courses,
  };
}

// Absences in a row, counted from the student's latest lesson back.
export function absenceStreak(marks) {
  let n = 0;
  for (const m of marks) {
    if (m.status !== "absent") break;
    n += 1;
  }
  return n;
}

export function scorePct(rows) {
  const scored = rows.filter((s) => s.score != null && s.max_score);
  if (!scored.length) return null;
  // A score above the maximum (possible in old data) counts as 100%.
  return Math.round((scored.reduce((sum, s) => sum + Math.min(1, s.score / s.max_score), 0) / scored.length) * 100);
}

// Shapes raw server data into what the screens show.
export function buildTeacherView(raw, now = new Date()) {
  const studentsById = Object.fromEntries(raw.students.map((s) => [s.id, s]));
  const groupsById = Object.fromEntries(raw.groups.map((g) => [g.id, g]));
  const homeworksById = Object.fromEntries(raw.homeworks.map((h) => [h.id, h]));

  const rosters = {};
  raw.enrollments.forEach((e) => {
    if (!groupsById[e.group]) return;
    (rosters[e.group] = rosters[e.group] || []).push(e.student);
  });
  const roster = (groupId) =>
    (rosters[groupId] || [])
      .map((id) => studentsById[id])
      .filter(Boolean)
      .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const marksByLesson = {};
  raw.marks.forEach((m) => {
    (marksByLesson[m.lesson] = marksByLesson[m.lesson] || []).push(m);
  });

  const lessons = raw.lessons
    .filter((l) => l.status !== "cancelled")
    .map((l) => {
      const startsAt = new Date(l.starts_at);
      const endsAt = new Date(l.ends_at);
      const expected = (rosters[l.group] || []).length || groupsById[l.group]?.active_students || 0;
      const marked = (marksByLesson[l.id] || []).length;
      return {
        ...l,
        startsAt,
        endsAt,
        expected,
        marked,
        started: startsAt <= now,
        live: startsAt <= now && endsAt >= now,
        needsAttendance: startsAt <= now && expected > 0 && marked < expected,
      };
    });

  const today = lessons.filter((l) => isSameDay(l.startsAt, now));
  // "Сейчас": the lesson going on, else the next one today, else the next one at all.
  const current =
    today.find((l) => l.live) ||
    today.find((l) => l.startsAt > now) ||
    lessons.find((l) => l.startsAt > now) ||
    null;
  const unmarked = lessons.filter((l) => l.needsAttendance && !l.live).reverse();

  const queue = raw.queue
    .map((s) => ({ ...s, group: homeworksById[s.homework]?.group, groupName: homeworksById[s.homework]?.group_name }))
    .sort((a, b) => new Date(a.submitted_at || 0) - new Date(b.submitted_at || 0));

  const coursesById = Object.fromEntries(raw.courses.map((c) => [c.id, c]));

  // Marks per student, newest lesson first.
  const marksByStudent = {};
  raw.marks.forEach((m) => {
    (marksByStudent[m.student] = marksByStudent[m.student] || []).push(m);
  });
  Object.values(marksByStudent).forEach((list) =>
    list.sort((a, b) => new Date(b.lesson_starts_at) - new Date(a.lesson_starts_at)),
  );

  // Students of the teacher's active groups, each with the first group they are in.
  const myStudents = [];
  const seen = new Set();
  raw.groups.forEach((g) =>
    (rosters[g.id] || []).forEach((id) => {
      if (seen.has(id) || !studentsById[id]) return;
      seen.add(id);
      myStudents.push({ student: studentsById[id], group: g });
    }),
  );

  // «Требует внимания»: 2+ absences in a row, attendance below 60% (at least 4 lessons).
  const streaks = [];
  const lowAttendance = [];
  myStudents.forEach(({ student, group }) => {
    const list = marksByStudent[student.id] || [];
    const streak = absenceStreak(list);
    if (streak >= 2) streaks.push({ student, group: list[0]?.group || group.id, groupName: list[0]?.group_name || group.name, streak });
    const pct = attendancePct(list);
    if (list.length >= 4 && pct != null && pct < 60) lowAttendance.push({ student, group: group.id, groupName: group.name, pct });
  });
  streaks.sort((a, b) => b.streak - a.streak);
  lowAttendance.sort((a, b) => a.pct - b.pct);

  // Published homework nobody handed in yet, after its deadline (or after 2 days without one).
  const twoDaysAgo = addDays(now, -2);
  const silentHomeworks = raw.homeworks.filter((h) => {
    if (!h.is_published || !h.total_students) return false;
    const handed = (h.submitted_count || 0) + (h.graded_count || 0) + (h.returned_count || 0);
    if (handed) return false;
    return h.due_at ? new Date(h.due_at) < now : new Date(h.published_at || h.created_at) < twoDaysAgo;
  });

  return {
    me: raw.me,
    dashboard: raw.dashboard,
    groups: raw.groups,
    groupsById,
    rules: raw.rules,
    courseName: (courseId) => coursesById[courseId]?.name || "",
    homeworks: raw.homeworks,
    homeworksById,
    students: raw.students,
    studentsById,
    roster,
    lessons,
    today,
    current,
    unmarked,
    queue,
    marks: raw.marks,
    graded: raw.graded,
    marksOf: (studentId) => marksByStudent[studentId] || [],
    myStudents,
    streaks,
    lowAttendance,
    silentHomeworks,
    attentionCount: unmarked.length + streaks.length + lowAttendance.length + silentHomeworks.length + (queue.length ? 1 : 0),
    nextLessonOf: (groupId) => lessons.find((l) => l.group === groupId && l.startsAt > now) || null,
  };
}
