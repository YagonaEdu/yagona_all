/* Shared bits of the parent cabinet. Visual blocks come from the student cabinet (sx-* / fx-*). */
import { useOutletContext } from "react-router-dom";
import { tr } from "@/i18n/studentText";
import { moneyExact } from "@/utils/format";

export function useParentCabinet() {
  return useOutletContext();
}

export const ATTENDANCE_LABELS = {
  present: tr("Был на уроке"),
  late: tr("Опоздал"),
  absent: tr("Пропустил"),
  excused: tr("Уважительная"),
};

export const ATTENDANCE_TONES = { present: "teal", late: "amber", absent: "red", excused: "blue" };

export const HOMEWORK_LABELS = {
  todo: tr("Не сдано"),
  returned: tr("На доработке"),
  overdue: tr("Просрочено"),
  submitted: tr("На проверке"),
  graded: tr("Проверено"),
};

export const HOMEWORK_TONES = { todo: "amber", returned: "amber", overdue: "red", submitted: "blue", graded: "teal" };

export function firstName(fullName) {
  return String(fullName || "").split(" ")[0] || fullName || "";
}

export function hasDebt(debt) {
  return Number(debt?.amount || 0) > 0;
}

export function debtText(debt) {
  return moneyExact(debt?.amount || 0, debt?.currency || "UZS");
}

/** "8/10" or "8" when the homework has no maximum. */
export function scoreText(row) {
  if (row.score == null) return "—";
  return row.max_score ? `${row.score}/${row.max_score}` : String(row.score);
}

export function percentTone(percent) {
  if (percent == null) return "grey";
  if (percent >= 80) return "teal";
  if (percent >= 60) return "amber";
  return "red";
}
