/** Rules about centres and their licences used by every screen of the platform cabinet. */
import { PLAN_LABELS } from "@/constants";
import { pluralRu, today } from "@/utils/format";

export const centersCount = (count) => pluralRu(count, ["центр", "центра", "центров"]);

/** Monthly revenue: only centres that pay now, not trials, expired or switched off ones. */
export function monthlyRevenue(tenants) {
  return tenants
    .filter((row) => row.license_status === "active")
    .reduce((sum, row) => sum + Number(row.monthly_price || 0), 0);
}

export function countByStatus(tenants) {
  const counts = { active: 0, trial: 0, expired: 0, suspended: 0 };
  tenants.forEach((row) => {
    if (counts[row.license_status] != null) counts[row.license_status] += 1;
  });
  return counts;
}

export function planName(code, plans = []) {
  return plans.find((item) => item.code === code)?.name || PLAN_LABELS[code] || code;
}

export function daysUntil(dateValue) {
  if (!dateValue) return null;
  const end = new Date(`${String(dateValue).slice(0, 10)}T12:00:00`);
  const start = new Date(`${today()}T12:00:00`);
  return Math.round((end - start) / 86400000);
}

/** Why a centre needs the admin now, most urgent first: { text, tone, order } or null. */
export function attentionOf(row) {
  const left = daysUntil(row.licensed_until);
  if (row.license_status === "expired") {
    return { text: `Лицензия истекла ${-left} дн. назад`, tone: "expired", order: 0 };
  }
  if (row.is_active && left != null && left <= 14) {
    return {
      text: left === 0 ? "Истекает сегодня" : `Истекает через ${left} дн.`,
      tone: "trial",
      order: 1,
    };
  }
  if (!row.is_active) return { text: "Отключён", tone: "suspended", order: 2 };
  if (!row.contract_number) return { text: "Нет номера договора", tone: "", order: 3 };
  return null;
}
