import { APP_MODES } from "@/constants";
import { t } from "@/i18n";
import { api, getSession, setSession } from "@/services/api/client";
import { buildQuery, getList } from "@/services/api/paginate";

export async function listPlatformPlans(params = "") {
  const query = params ? `?${params}` : "?page_size=100";
  return getList(`/platform/plans${query}`, { tenant: false });
}

export async function createPlatformPlan(payload) {
  return api.post("/platform/plans", payload, { tenant: false });
}

export async function updatePlatformPlan(id, payload) {
  return api.patch(`/platform/plans/${id}`, payload, { tenant: false });
}

export async function listPlatformTenants(params = "") {
  const query = params ? `?${params}` : "?page_size=100";
  return getList(`/platform/tenants${query}`, { tenant: false });
}

export async function getPlatformTenant(id) {
  return api.get(`/platform/tenants/${id}`, { tenant: false });
}

export async function createPlatformTenant(payload) {
  return api.post("/platform/tenants", payload, { tenant: false });
}

export async function updatePlatformTenant(id, payload) {
  return api.patch(`/platform/tenants/${id}`, payload, { tenant: false });
}

export const patchPlatformTenant = updatePlatformTenant;

export async function getPlatformAIUsage(days = 30) {
  return api.get(`/platform/ai/usage?days=${days}`, { tenant: false });
}

export async function updatePlatformAIAccess(id, payload) {
  return api.patch(`/platform/ai/centers/${id}`, payload, { tenant: false });
}

export async function listPlatformStudents(params = "") {
  const query = params ? `?${params}` : "?page_size=100";
  return getList(`/platform/students${query}`, { tenant: false });
}

/** One page: { count, next, results }. The register is too long to load whole. */
export async function pagePlatformStudents(params) {
  return api.get(`/platform/students${buildQuery(params)}`, { tenant: false });
}

/** Journal of the platform admins, newest first: { count, next, results }. */
export async function listPlatformAudit(params = {}) {
  return api.get(`/platform/audit${buildQuery(params)}`, { tenant: false });
}

export async function platformStudentsSummary(tenantId = "") {
  const query = tenantId ? `?tenant=${tenantId}` : "";
  return api.get(`/platform/students/summary${query}`, { tenant: false });
}

export function enterEducationCenter(tenantId, tenantSlug = "") {
  const session = getSession();
  const membership = (session.memberships || []).find(
    (item) => String(item.tenant_id) === String(tenantId),
  );
  if (!membership && !session.user?.is_superuser) {
    throw new Error(t("common.centerNotFound"));
  }
  const slug = String(tenantSlug || membership?.tenant_slug || "").toLowerCase();
  setSession({
    tenantId: String(tenantId),
    tenantSlug: slug,
    mode: APP_MODES.EDUCATION_ADMIN,
  });
  return membership || { tenant_id: String(tenantId), tenant_slug: slug };
}
