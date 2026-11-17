// Group schedule line («Пн, Ср, Пт · 14:00») from the server's schedule rules.

// Server weekday: 0 = Monday … 6 = Sunday.
const DAYS = {
  ru: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
  uz: ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"],
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
};

export function scheduleLine(rules, groupId, language) {
  const mine = (rules || []).filter((r) => r.group === groupId).sort((a, b) => a.weekday - b.weekday);
  if (!mine.length) return "";
  const names = DAYS[language] || DAYS.ru;
  const days = [...new Set(mine.map((r) => names[r.weekday]))].join(", ");
  const time = String(mine[0].starts_at || "").slice(0, 5);
  return time ? `${days} · ${time}` : days;
}

// How far the group is through its course dates (start_date → end_date).
export function courseProgress(group, now = new Date()) {
  if (!group?.start_date || !group?.end_date) return null;
  const start = new Date(group.start_date).getTime();
  const end = new Date(group.end_date).getTime();
  if (!(end > start)) return null;
  return Math.max(0, Math.min(1, (now.getTime() - start) / (end - start)));
}

// Short badge for a group («E7», «MA») from its name.
export function groupBadge(name) {
  const clean = String(name || "").replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
  const parts = clean.split(/[\s-]+/).filter(Boolean);
  if (!parts.length) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}
