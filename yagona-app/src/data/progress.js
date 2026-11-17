// Progress built only from server data: attendance marks, homework hand-ins
// and grades. Used for real accounts; the demo keeps its own numbers.

const ATTENDED = new Set(["present", "late"]);
const STREAK_GAP_MS = 7 * 24 * 60 * 60 * 1000;

function dayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function markDate(row) {
  const raw = row.lesson_starts_at || row.created_at;
  return raw ? new Date(raw) : null;
}

// Lesson days in a row without an absence, counted back from the latest
// marked lesson, plus which days of this week (Mon..Sun) had a visit.
export function buildStreak(attendance = [], now = new Date()) {
  const byDay = new Map();
  attendance.forEach((row) => {
    const date = markDate(row);
    if (!date || date > now) return;
    const key = dayKey(date);
    const entry = byDay.get(key) || { date, attended: true };
    if (!ATTENDED.has(row.status)) entry.attended = false;
    byDay.set(key, entry);
  });
  const days = [...byDay.values()].sort((a, b) => b.date - a.date);
  let count = 0;
  // A streak from weeks ago is not a streak any more: it ends when the last
  // marked lesson is older than a week.
  const fresh = days.length && now - days[0].date <= STREAK_GAP_MS;
  for (const day of fresh ? days : []) {
    if (!day.attended) break;
    count += 1;
  }
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    return Boolean(byDay.get(dayKey(date))?.attended);
  });
  return { days: count, week, girih: null, freezes: 0 };
}

function attendedCount(attendance = []) {
  return attendance.filter((row) => ATTENDED.has(row.status)).length;
}

function handedIn(assignments = []) {
  return assignments.filter((item) => item.submittedAt || item.status === "review" || item.status === "graded");
}

function graded(assignments = []) {
  return assignments.filter((item) => item.status === "graded" && item.score != null);
}

function percent(item) {
  return item.maxScore ? item.score / item.maxScore : item.score / 100;
}

// 10 stars for each lesson attended, 20 for each hand-in and up to 10 more
// for the grade. Stars are never spent, so they double as experience.
export function earnedStars({ assignments = [], attendance = [] }) {
  const gradeStars = graded(assignments).reduce(
    (sum, item) => sum + Math.round(Math.min(1, Math.max(0, percent(item))) * 10),
    0,
  );
  return attendedCount(attendance) * 10 + handedIn(assignments).length * 20 + gradeStars;
}

// The newest graded homework for the «Новая оценка» card.
export function latestGrade(assignments = []) {
  const list = graded(assignments).sort(
    (a, b) => (b.gradedAt?.getTime() || 0) - (a.gradedAt?.getTime() || 0),
  );
  const item = list[0];
  if (!item) return null;
  return { score: item.score, course: item.courseName, title: item.title, max: item.maxScore || 100 };
}

function goal(id, icon, current, target) {
  return {
    id,
    icon,
    titleKey: `ach_${id}`,
    bodyKey: `ach_${id}_body`,
    earned: current >= target,
    progress: Math.min(1, current / target),
  };
}

export function buildAchievements({ assignments = [], attendance = [], streak }) {
  const onTime = handedIn(assignments).filter(
    (item) => item.dueAt && item.submittedAt && item.submittedAt <= item.dueAt,
  ).length;
  const excellent = graded(assignments).filter((item) => percent(item) >= 0.9).length;
  return [
    goal("first", "rocket", handedIn(assignments).length, 1),
    goal("streak7", "flame", streak?.days || 0, 7),
    goal("lessons20", "school", attendedCount(attendance), 20),
    goal("ontime10", "time", onTime, 10),
    goal("excellent5", "trophy", excellent, 5),
  ];
}
