import { t } from "@/i18n";

/* The platform admin can turn AI off for a centre or cap its monthly use (backend ai/service.py). */
const ACCESS_CODES = ["ai_disabled", "ai_limit_reached"];

/** A readable text when AI is closed for the centre, otherwise "". */
export function aiAccessError(error) {
  const code = error?.payload?.code;
  return ACCESS_CODES.includes(code) ? t(`ai.err_${code}`) : "";
}
