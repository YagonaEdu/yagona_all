export function digits(value) {
  return String(value || "").replace(/\D/g, "");
}

export function firstName(fullName, fallback = "") {
  const part = String(fullName || "")
    .trim()
    .split(/\s+/)[0];
  return part || fallback;
}

export function initials(fullName) {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const letters = `${parts[0]?.[0] || ""}${parts[1]?.[0] || ""}`.toUpperCase();
  return letters || "Y";
}

export function greetingKey(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "goodMorning";
  if (hour >= 12 && hour < 17) return "goodAfternoon";
  return "goodEvening";
}

export function localeFor(language) {
  if (language === "uz") return "uz-UZ";
  if (language === "en") return "en-GB";
  return "ru-RU";
}

// Uzbek names are written out by hand: phone engines (Hermes) and many
// browsers have no "uz" locale data and print "M11 4, Wed" instead.
const UZ_MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
const UZ_MONTHS_SHORT = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
const UZ_WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];
const UZ_WEEKDAYS_SHORT = ["Ya", "Du", "Se", "Cho", "Pa", "Ju", "Sh"];

function cap(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// «Ноябрь 2026», «Noyabr 2026», «November 2026».
export function formatMonthYear(date, language) {
  if (language === "uz") return `${cap(UZ_MONTHS[date.getMonth()])} ${date.getFullYear()}`;
  return cap(new Intl.DateTimeFormat(localeFor(language), { month: "long", year: "numeric" }).format(date).replace(" г.", ""));
}

// One or two letters for calendar headers: «П», «Du», «M».
export function formatWeekdayNarrow(date, language) {
  if (language === "uz") return UZ_WEEKDAYS_SHORT[date.getDay()];
  return cap(new Intl.DateTimeFormat(localeFor(language), { weekday: "narrow" }).format(date));
}

export function formatLongDate(date, language) {
  if (language === "uz") return `${cap(UZ_WEEKDAYS[date.getDay()])}, ${date.getDate()}-${UZ_MONTHS[date.getMonth()]}`;
  const formatted = new Intl.DateTimeFormat(localeFor(language), {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatWeekdayShort(date, language) {
  if (language === "uz") return UZ_WEEKDAYS_SHORT[date.getDay()].toUpperCase();
  return new Intl.DateTimeFormat(localeFor(language), { weekday: "short" })
    .format(date)
    .replace(".", "")
    .toUpperCase();
}

export function formatDayMonth(date, language) {
  if (language === "uz") return `${date.getDate()}-${UZ_MONTHS_SHORT[date.getMonth()]}`;
  return new Intl.DateTimeFormat(localeFor(language), {
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatClock(date) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function formatMoney(amount, currency, language) {
  const number = Math.round(Number(amount) || 0);
  const grouped = String(number).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (currency === "UZS") {
    if (language === "en") return `${grouped} UZS`;
    if (language === "uz") return `${grouped} soʻm`;
    return `${grouped} сум`;
  }
  return `${grouped} ${currency || ""}`.trim();
}

export function startOfDay(date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

export function endOfDay(date) {
  const next = new Date(date);
  next.setHours(23, 59, 59, 999);
  return next;
}

export function startOfWeekMonday(date) {
  const next = startOfDay(date);
  const weekday = next.getDay();
  const shift = weekday === 0 ? -6 : 1 - weekday;
  next.setDate(next.getDate() + shift);
  return next;
}

export function isSameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function minutesBetween(from, to) {
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
}

export function staffName(member) {
  if (!member) return "";
  const user = member.user || {};
  return (
    user.name ||
    [user.first_name, user.last_name].filter(Boolean).join(" ") ||
    user.email ||
    ""
  );
}

export function staffPhone(member) {
  return member?.user?.phone || "";
}

export function telUrl(phone) {
  const d = digits(phone);
  if (!d) return null;
  return d.startsWith("998") ? `tel:+${d}` : `tel:+${d}`;
}

export function telegramUrl(phone) {
  const d = digits(phone);
  if (d.length < 9) return null;
  return `tg://resolve?phone=${d}`;
}

export function isOnlineRoom(name) {
  return /online|онлайн|onlayn/i.test(String(name || ""));
}
