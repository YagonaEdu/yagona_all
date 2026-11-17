/* Pure billing helpers for the payments page: no React, no requests except fetchAll. */
import { getList } from "@/services/api/paginate";
import { formatDate, localIsoDate, today } from "@/utils/format";
import { activeLanguage, formatDateTime, numberLocaleTag, translated } from "@/i18n";

export const PAYMENT_METHODS = [
  { value: "cash", label: "t:aBill.cash" },
  { value: "card", label: "t:aBill.card" },
  { value: "bank_transfer", label: "t:aBill.bankTransfer" },
  { value: "click", label: "Click" },
  { value: "payme", label: "Payme" },
].map(translated);

export const STATUS_LABELS = translated({
  paid: "t:aBill.stPaid",
  partially_paid: "t:aBill.stPartial",
  debt: "t:aBill.stDebt",
  overdue: "t:aBill.stOverdue",
});

/* Status tabs above the table, most urgent first ("" = everyone). */
export const STATUS_TABS = ["", "overdue", "debt", "partially_paid", "paid"];

export function methodLabel(value) {
  return PAYMENT_METHODS.find((item) => item.value === value)?.label || value || "—";
}

export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function invoiceBalance(invoice) {
  return Math.max(0, num(invoice.amount) - num(invoice.paid_amount));
}

export function isOpenInvoice(invoice) {
  return !["void", "draft", "paid"].includes(invoice.status) && invoiceBalance(invoice) > 0;
}

export function isOverdueInvoice(invoice, now = new Date()) {
  if (!isOpenInvoice(invoice)) return false;
  return invoice.status === "overdue" || new Date(invoice.due_at) < now;
}

export function dayKey(value) {
  return localIsoDate(value);
}

export function addDays(day, days) {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localIsoDate(d);
}

/* Period shown by the page: a day, a Monday-to-Sunday week, a month, or two picked dates. */
export function periodRange(preset, anchor, customFrom, customTo) {
  if (preset === "custom") {
    const from = customFrom || anchor;
    const to = customTo || anchor;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  if (preset === "today") return { from: anchor, to: anchor };
  const d = new Date(`${anchor}T12:00:00`);
  if (preset === "week") {
    const from = addDays(anchor, d.getDay() === 0 ? -6 : 1 - d.getDay());
    return { from, to: addDays(from, 6) };
  }
  return {
    from: localIsoDate(new Date(d.getFullYear(), d.getMonth(), 1)),
    to: localIsoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  };
}

/* Moves the anchor one period back (-1) or forward (+1). */
export function shiftAnchor(preset, anchor, step) {
  if (preset === "today") return addDays(anchor, step);
  if (preset === "week") return addDays(anchor, step * 7);
  const d = new Date(`${anchor}T12:00:00`);
  return localIsoDate(new Date(d.getFullYear(), d.getMonth() + step, 1));
}

export function periodTitle(preset, range) {
  if (preset === "month") {
    return formatDateTime(new Date(`${range.from}T12:00:00`), { month: "long", year: "numeric" });
  }
  if (range.from === range.to) return formatDate(range.from);
  return `${formatDate(range.from)} — ${formatDate(range.to)}`;
}

export function inRange(value, range) {
  if (!value) return false;
  const day = dayKey(value);
  return day >= range.from && day <= range.to;
}

export function idempotencyKey() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** Whole list in a few large pages. */
export function fetchAll(path) {
  return getList(`${path}${path.includes("?") ? "&" : "?"}page_size=500`);
}

export function studentStatus(invoices, now = new Date()) {
  const open = invoices.filter(isOpenInvoice);
  if (!open.length) return "paid";
  if (open.some((item) => isOverdueInvoice(item, now))) return "overdue";
  if (open.some((item) => num(item.paid_amount) > 0)) return "partially_paid";
  return "debt";
}

/* «1,2 млн» / «850 тыс.» in the page's language: chart labels only; full sums everywhere else. */
export function shortMoney(value) {
  const amount = Math.round(num(value));
  if (activeLanguage() === "uz") {
    // Browsers have no Uzbek compact numbers (they print the Russian «млн»).
    const short = (n, unit) => `${String(Math.round(n * 10) / 10).replace(".", ",")} ${unit}`;
    if (Math.abs(amount) >= 1_000_000_000) return short(amount / 1_000_000_000, "mlrd");
    if (Math.abs(amount) >= 1_000_000) return short(amount / 1_000_000, "mln");
    if (Math.abs(amount) >= 1_000) return short(amount / 1_000, "ming");
    return String(amount);
  }
  return new Intl.NumberFormat(numberLocaleTag(), { notation: "compact", maximumFractionDigits: 1 }).format(amount);
}

/**
 * One row per student with at least one invoice: charged, paid and still owed,
 * the latest payment, the first active group, open invoices and payment history.
 */
export function buildStudentRows({ students, invoices, payments, groups, courses, enrollments }) {
  const now = new Date();
  const groupById = new Map(groups.map((item) => [String(item.id), item]));
  const courseById = new Map(courses.map((item) => [String(item.id), item]));
  const placeByStudent = new Map();
  enrollments
    .filter((item) => item.status === "active")
    .forEach((item) => {
      const key = String(item.student);
      const group = groupById.get(String(item.group));
      if (placeByStudent.has(key) || !group) return;
      placeByStudent.set(key, {
        groupId: String(group.id),
        groupName: group.name || "",
        courseId: String(group.course || ""),
        courseName: courseById.get(String(group.course))?.name || "",
      });
    });

  const paymentsByInvoice = new Map();
  payments
    .filter((item) => item.status === "succeeded")
    .forEach((item) => {
      const key = String(item.invoice);
      if (!paymentsByInvoice.has(key)) paymentsByInvoice.set(key, []);
      paymentsByInvoice.get(key).push(item);
    });

  const invoicesByStudent = new Map();
  invoices
    .filter((item) => !["void", "draft"].includes(item.status))
    .forEach((item) => {
      const key = String(item.student);
      if (!invoicesByStudent.has(key)) invoicesByStudent.set(key, []);
      invoicesByStudent.get(key).push(item);
    });

  const noPlace = { groupId: "", groupName: "", courseId: "", courseName: "" };
  return students
    .map((student) => {
      const id = String(student.id);
      const own = invoicesByStudent.get(id) || [];
      if (!own.length) return null;
      const history = own
        .flatMap((invoice) =>
          (paymentsByInvoice.get(String(invoice.id)) || []).map((payment) => ({ payment, invoice })),
        )
        .sort((a, b) => new Date(b.payment.paid_at) - new Date(a.payment.paid_at));
      const open = own.filter(isOpenInvoice).sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
      const oldestOverdue = open.find((item) => isOverdueInvoice(item, now));
      return {
        id,
        student,
        ...(placeByStudent.get(id) || noPlace),
        charged: own.reduce((sum, item) => sum + num(item.amount), 0),
        paid: own.reduce((sum, item) => sum + num(item.paid_amount), 0),
        debt: open.reduce((sum, item) => sum + invoiceBalance(item), 0),
        status: studentStatus(own, now),
        invoices: [...own].sort((a, b) => new Date(b.due_at) - new Date(a.due_at)),
        openInvoices: open,
        history,
        lastPayment: history[0]?.payment || null,
        nextDue: open[0]?.due_at || "",
        overdueDays: oldestOverdue
          ? Math.max(0, Math.floor((now - new Date(oldestOverdue.due_at)) / 86_400_000))
          : 0,
        currency: own[0]?.currency || "UZS",
      };
    })
    .filter(Boolean);
}

/* Totals for the four figure cards. */
export function periodTotals({ payments, invoices, rows, range }) {
  const succeeded = payments.filter((item) => item.status === "succeeded");
  const inPeriod = succeeded.filter((item) => inRange(item.paid_at, range));
  const collected = inPeriod.reduce((sum, item) => sum + num(item.amount), 0);
  const day = today();
  const todayPayments = succeeded.filter((item) => dayKey(item.paid_at) === day);
  return {
    collected,
    collectedCount: inPeriod.length,
    average: inPeriod.length ? Math.round(collected / inPeriod.length) : 0,
    debt: rows.reduce((sum, row) => sum + row.debt, 0),
    debtors: rows.filter((row) => row.debt > 0).length,
    expected: invoices
      .filter((item) => isOpenInvoice(item) && inRange(item.due_at, range))
      .reduce((sum, item) => sum + invoiceBalance(item), 0),
    today: todayPayments.reduce((sum, item) => sum + num(item.amount), 0),
    todayCount: todayPayments.length,
  };
}

/* Sums for the chart: by day up to two months, by month beyond that; a single day
   is shown as the week ending on it. */
export function incomeSeries(payments, range) {
  const succeeded = payments.filter((item) => item.status === "succeeded");
  const total = (part) =>
    succeeded.filter((item) => inRange(item.paid_at, part)).reduce((sum, item) => sum + num(item.amount), 0);
  const days =
    Math.round((new Date(`${range.to}T12:00:00`) - new Date(`${range.from}T12:00:00`)) / 86_400_000) + 1;
  if (days <= 1) return incomeSeries(payments, { from: addDays(range.from, -6), to: range.to });
  if (days <= 62) {
    return Array.from({ length: days }, (_, i) => {
      const key = addDays(range.from, i);
      return { key, label: formatDate(key).slice(0, 5), title: formatDate(key), amount: total({ from: key, to: key }) };
    });
  }
  const start = new Date(`${range.from}T12:00:00`);
  const end = new Date(`${range.to}T12:00:00`);
  const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
  return Array.from({ length: months }, (_, i) => {
    const first = new Date(start.getFullYear(), start.getMonth() + i, 1);
    const part = {
      from: localIsoDate(first),
      to: localIsoDate(new Date(first.getFullYear(), first.getMonth() + 1, 0)),
    };
    return {
      key: part.from,
      label: formatDateTime(first, { month: "short" }),
      title: formatDateTime(first, { month: "long", year: "numeric" }),
      amount: total(part),
    };
  });
}

/* Collected share per group, biggest charge first. */
export function groupCollection(rows) {
  const byGroup = new Map();
  rows.forEach((row) => {
    if (!row.groupId) return;
    const item = byGroup.get(row.groupId) || { id: row.groupId, name: row.groupName, charged: 0, paid: 0, debt: 0, students: 0 };
    item.charged += row.charged;
    item.paid += row.paid;
    item.debt += row.debt;
    item.students += 1;
    byGroup.set(row.groupId, item);
  });
  return [...byGroup.values()]
    .map((item) => ({ ...item, pct: item.charged ? Math.min(100, Math.round((item.paid / item.charged) * 100)) : 0 }))
    .sort((a, b) => b.charged - a.charged);
}
