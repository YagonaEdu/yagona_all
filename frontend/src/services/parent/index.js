/* Parent cabinet API: read-only, the backend scopes every answer to the parent's own children. */
import { activeLanguage } from "@/i18n";
import { api } from "@/services/api/client";
import { buildQuery as query } from "@/services/api/paginate";

const CHILD_KEY = "yagona-parent-child";

export function listChildren() {
  return api.get("/parent/children");
}

export function getOverview(childId) {
  return api.get(`/parent/children/${childId}/overview${query({ lang: activeLanguage() })}`);
}

export function listSchedule(childId, from, to) {
  return api.get(
    `/parent/children/${childId}/schedule${query({ from: from.toISOString(), to: to.toISOString() })}`,
  );
}

export function getProgress(childId) {
  return api.get(`/parent/children/${childId}/progress`);
}

export function listHomework(childId) {
  return api.get(`/parent/children/${childId}/homework`);
}

export function getPayments(childId) {
  return api.get(`/parent/children/${childId}/payments`);
}

export function listParentNotifications() {
  return api.get("/parent/notifications");
}

export function getParentProfile() {
  return api.get("/parent/profile");
}

/** The child picked last time (several children: one cabinet, a switch in the top bar). */
export function rememberedChild() {
  try {
    return localStorage.getItem(CHILD_KEY) || "";
  } catch {
    return "";
  }
}

export function rememberChild(id) {
  try {
    localStorage.setItem(CHILD_KEY, String(id || ""));
  } catch {
    /* storage unavailable */
  }
}
