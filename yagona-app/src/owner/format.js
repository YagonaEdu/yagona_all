// Pure helpers of the owner's cabinet: backend statuses, names, dates and
// error texts. No React here, so they are easy to read and to test.
import { localeFor } from "../home/formatters";

export const ROLE_KEYS = {
  owner: "ownRoleOwner",
  admin: "ownRoleAdmin",
  teacher: "ownRoleTeacher",
  accountant: "ownRoleAccountant",
  student: "ownRoleStudent",
};

// Backend status → [pill tone, label key]. Unknown values show as grey raw text.
export const STATUS = {
  student: {
    active: ["teal", "ownStActive"],
    inactive: ["amber", "ownStInactive"],
    archived: ["gray", "ownStArchived"],
  },
  group: {
    planned: ["blue", "ownGrPlanned"],
    active: ["teal", "ownStActive"],
    completed: ["gray", "ownGrCompleted"],
    archived: ["gray", "ownStArchived"],
  },
  lesson: {
    scheduled: ["blue", "ownLsScheduled"],
    completed: ["teal", "ownLsCompleted"],
    cancelled: ["red", "ownLsCancelled"],
  },
  invoice: {
    draft: ["gray", "ownInvDraft"],
    issued: ["amber", "ownInvIssued"],
    partially_paid: ["blue", "ownInvPartial"],
    paid: ["teal", "ownInvPaid"],
    void: ["gray", "ownInvVoid"],
    overdue: ["red", "ownInvOverdue"],
  },
  payment: {
    pending: ["amber", "ownPayPending"],
    succeeded: ["teal", "ownPaySucceeded"],
    failed: ["red", "ownPayFailed"],
    refunded: ["gray", "ownPayRefunded"],
    reversed: ["gray", "ownPayReversed"],
  },
};

export function statusPill(t, kind, value) {
  const found = STATUS[kind]?.[value];
  return found ? { tone: found[0], label: t(found[1]) } : { tone: "gray", label: value || "—" };
}

// Overdue is not stored on the invoice: an unpaid one past its due date counts too.
export function invoiceStatus(invoice, now = new Date()) {
  const open = !["paid", "void", "draft"].includes(invoice.status);
  if (open && invoice.due_at && new Date(invoice.due_at) < now) return "overdue";
  return invoice.status;
}

// "3 ноября 2026" from an ISO date or datetime; "" when missing.
export function formatFullDate(value, language) {
  if (!value) return "";
  const date = new Date(String(value).length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(localeFor(language), { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export function roleLabel(t, role) {
  return ROLE_KEYS[role] ? t(ROLE_KEYS[role]) : role || "";
}

export function personName(user, fallback = "—") {
  if (!user) return fallback;
  return user.name || [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email || user.phone || fallback;
}

// Title and hint for a failed request, in the user's language.
export function errorText(t, error) {
  if (error?.message === "NETWORK_TIMEOUT") return { title: t("ownLoadError"), body: t("noConnection") };
  if (error?.status === 403) return { title: t("ownNoAccess"), body: t("ownNoAccessHint") };
  return { title: t("ownLoadError"), body: error?.message || t("ownLoadErrorHint") };
}
