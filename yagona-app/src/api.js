import { API_BASE, API_ORIGIN } from "./config";
import { clearSession, loadSession, saveSession, updateSession } from "./session";
import { DEMO_LOGIN, demoTokens, mockRequest } from "./data/mockServer";

export { API_ORIGIN };

// Through a free tunnel (ngrok) requests wait in a queue on the way to the
// server; 12 s cut off the last ones of a login burst before they were even
// sent. 25 s lets them arrive while a dead server is still reported in time.
const FETCH_MS = 25000;

function isNetworkFailure(error) {
  const message = String(error?.message || error || "");
  return (
    error?.name === "AbortError" ||
    /Network request (timed out|failed)|Failed to fetch|fetch failed|Network Error|NetworkError|aborted|cancell?ed/i.test(message)
  );
}

async function fetchWithTimeout(url, options, timeoutMs = FETCH_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (isNetworkFailure(error)) {
      const wrapped = new Error("NETWORK_TIMEOUT");
      wrapped.cause = error;
      throw wrapped;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export class ApiError extends Error {
  constructor(status, payload) {
    super(formatMessage(status, payload));
    this.status = status;
    this.payload = payload;
  }
}

// AI closed for the centre (turned off or the monthly limit spent): one message in the user's language.
const AI_LIMIT_TEXT = {
  ru: "Лимит AI исчерпан! Напишите администратору вашего учебного центра.",
  uz: "AI limiti tugadi! O‘quv markazingiz administratoriga yozing.",
  en: "AI limit reached! Write to your learning centre's administrator.",
};
let apiLanguage = "ru";

/** Called by LanguageProvider so server errors can be shown in the chosen language. */
export function setApiLanguage(code) {
  if (AI_LIMIT_TEXT[code]) apiLanguage = code;
}

function formatMessage(status, payload) {
  if (!payload) return `Ошибка ${status}`;
  if (payload.code === "ai_disabled" || payload.code === "ai_limit_reached") return AI_LIMIT_TEXT[apiLanguage];
  if (payload.message) return String(payload.message);
  const details = flattenDetails(payload.details);
  if (details) return details;
  if (payload.detail) return String(payload.detail);
  return `Ошибка ${status}`;
}

function flattenDetails(details) {
  if (!details) return "";
  if (typeof details === "string") return details;
  if (Array.isArray(details)) return details.map(String).join(", ");
  if (typeof details === "object") {
    return Object.entries(details)
      .map(([key, value]) => `${key}: ${flattenDetails(value)}`)
      .join("; ");
  }
  return String(details);
}

async function parseBody(response) {
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

// Called when the login has expired for good (the refresh token was
// rejected): the app goes back to the login screen.
const expiredListeners = new Set();
export function onSessionExpired(listener) {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

async function expireSession() {
  await clearSession();
  expiredListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A listener error must not hide the original 401.
    }
  });
}

// The server rotates refresh tokens and blocks the old one right away, so
// only one refresh may run at a time. Requests that get a 401 together all
// wait for the same refresh instead of each trying (and failing) on their own.
let refreshing = null;

function refreshAccess() {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function doRefresh() {
  const session = await loadSession();
  if (!session?.refresh) return false;
  const response = await fetchWithTimeout(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: session.refresh }),
  });
  const data = await parseBody(response);
  if (!response.ok || !data?.access) {
    // 401/400: the refresh token is dead. Other errors (server down) keep the
    // session so the next try can still work.
    if (response.status === 401 || response.status === 400 || response.ok) await expireSession();
    return false;
  }
  await updateSession({ access: data.access, refresh: data.refresh || session.refresh });
  return true;
}

export async function request(
  path,
  // timeout: AI answers (AI Ustoz) may take much longer than ordinary requests.
  { method = "GET", body, tenant = true, tenantId, retry = true, timeout } = {},
) {
  const session = (await loadSession()) || {};
  if (session.demo) {
    return mockRequest(path, { method, body, tenantId: tenantId || session.tenantId });
  }
  const headers = { Accept: "application/json" };
  // FormData (file uploads) sets its own multipart Content-Type with a boundary.
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  if (session.access) headers.Authorization = `Bearer ${session.access}`;
  const activeTenant = tenantId || session.tenantId;
  if (tenant && activeTenant) headers["X-Tenant-ID"] = activeTenant;

  const response = await fetchWithTimeout(`${API_BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  }, timeout);

  if (response.status === 401 && retry && session.refresh) {
    // Another request may have refreshed the token while this one was on the way.
    const latest = await loadSession();
    const ok = latest?.access && latest.access !== session.access ? true : await refreshAccess();
    if (ok) return request(path, { method, body, tenant, tenantId, retry: false, timeout });
  } else if (response.status === 401 && !retry && session.access) {
    // Still 401 with a fresh token: the account was blocked or logged out elsewhere.
    await expireSession();
  }

  const data = await parseBody(response);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: "GET" }),
  post: (path, body, options) => request(path, { ...options, method: "POST", body }),
  put: (path, body, options) => request(path, { ...options, method: "PUT", body }),
  patch: (path, body, options) => request(path, { ...options, method: "PATCH", body }),
  delete: (path, options) => request(path, { ...options, method: "DELETE" }),
};

export function unwrapList(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.results)) return payload.results;
  return [];
}

export async function getList(path, options) {
  return unwrapList(await api.get(path, options));
}

export async function getOptionalList(path, options) {
  try {
    return { items: await getList(path, options), error: null };
  } catch (error) {
    if (error?.status === 403) return { items: [], error: null, forbidden: true };
    return { items: [], error };
  }
}

export async function getOptional(path, options) {
  try {
    return { data: await api.get(path, options), error: null };
  } catch (error) {
    if (error?.status === 403) return { data: null, error: null, forbidden: true };
    return { data: null, error };
  }
}

// Several GETs in one round trip through POST /batch (backend core/batch.py).
// Each answer has the same shape as getOptional() gives for a single path.
// An older backend without /batch, or the offline demo, gets the same paths
// as separate requests, so callers never depend on the server version.
let batchSupported = true;

function batchItem({ status, data }) {
  if (status >= 200 && status < 300) return { data, error: null };
  if (status === 403) return { data: null, error: null, forbidden: true };
  return { data: null, error: new ApiError(status, data) };
}

export async function batchGet(paths, options) {
  const session = (await loadSession()) || {};
  if (batchSupported && !session.demo && paths.length > 1) {
    try {
      const result = await api.post("/batch", { requests: paths }, options);
      if (Array.isArray(result?.responses) && result.responses.length === paths.length) {
        return result.responses.map(batchItem);
      }
    } catch (error) {
      if (error?.status === 404 || error?.status === 405) batchSupported = false;
      // Any other failure: the separate requests below report it path by path.
    }
  }
  return Promise.all(paths.map((path) => getOptional(path, options)));
}

// A batchGet() answer as getOptionalList() would give it.
export function asList(result) {
  return {
    items: result?.data ? unwrapList(result.data) : [],
    error: result?.error || null,
    ...(result?.forbidden ? { forbidden: true } : {}),
  };
}

// Offline demo account: no backend needed, data comes from data/mockServer.js.
export async function loginDemo() {
  const tokens = demoTokens();
  const memberships = mockRequest("/me/tenants");
  await saveSession({ ...tokens, demo: true, memberships, tenantId: memberships[0].tenant_id });
  return memberships[0];
}

export async function login(identifier, password) {
  if (String(identifier).trim().toLowerCase() === DEMO_LOGIN) return loginDemo();
  const previous = (await loadSession()) || {};
  await clearSession();
  const tokens = await api.post("/auth/token", { identifier, password }, { tenant: false, retry: false });
  await saveSession({
    access: tokens.access,
    refresh: tokens.refresh,
    user: tokens.user,
    tenantId: null,
    memberships: [],
  });
  let memberships;
  try {
    memberships = await api.get("/me/tenants", { tenant: false });
  } catch (error) {
    // Half a login must not stay on the phone: the next start would open an
    // empty cabinet.
    await clearSession();
    throw error;
  }
  if (!Array.isArray(memberships) || !memberships.length) {
    await clearSession();
    throw new Error("У аккаунта нет учебного центра.");
  }
  const tenantId = memberships.some((item) => item.tenant_id === previous.tenantId)
    ? previous.tenantId
    : memberships[0].tenant_id;
  await saveSession({
    access: tokens.access,
    refresh: tokens.refresh,
    user: tokens.user,
    memberships,
    tenantId,
  });
  return memberships.find((item) => item.tenant_id === tenantId) || memberships[0];
}

/** Changes the password and stays signed in: the server ends every session of the account on
    a password change, this phone's included, so a new one is opened with the new password. */
export async function changePassword(currentPassword, newPassword) {
  const session = (await loadSession()) || {};
  await api.post(
    "/me/password",
    { current_password: currentPassword, new_password: newPassword },
    { tenant: false },
  );
  if (session.demo) return;
  const identifier = session.user?.phone || session.user?.email;
  if (!identifier) return;
  try {
    const tokens = await api.post(
      "/auth/token",
      { identifier, password: newPassword },
      { tenant: false, retry: false },
    );
    await updateSession({ access: tokens.access, refresh: tokens.refresh, user: tokens.user });
  } catch {
    // The password is changed all the same; the next request asks to sign in again.
  }
}

export function currentMembership(session) {
  if (!session?.memberships?.length) return null;
  return (
    session.memberships.find((item) => item.tenant_id === session.tenantId) || session.memberships[0]
  );
}

// Backend roles (tenants.Membership.Role) → which cabinet the app opens.
// Staff who run the centre share the owner's cabinet; the backend still
// checks every request, so an accountant simply gets 403 on what it can't see.
export const OWNER_ROLES = ["owner", "admin", "accountant"];
export const TEACHER_ROLES = ["teacher"];

export function cabinetFor(session) {
  if (!session) return null;
  // The offline demo only has student data.
  if (session.demo) return "student";
  const role = currentMembership(session)?.role;
  if (OWNER_ROLES.includes(role)) return "owner";
  if (TEACHER_ROLES.includes(role)) return "teacher";
  return "student";
}

export async function switchTenant(tenantId) {
  const session = (await loadSession()) || {};
  const membership = (session.memberships || []).find(
    (item) => String(item.tenant_id) === String(tenantId),
  );
  if (!membership) {
    throw new Error("Учебный центр не найден.");
  }
  await updateSession({ tenantId: membership.tenant_id, studentId: null });
  return membership;
}

// Ends the login on the server too (the refresh token stops working), then
// forgets it on the phone. Works offline: the phone side always happens.
export async function logout() {
  const session = await loadSession();
  if (session?.refresh && !session.demo) {
    try {
      await request("/auth/logout", {
        method: "POST",
        body: { refresh: session.refresh },
        tenant: false,
        retry: false,
      });
    } catch {
      // Offline or already expired: nothing more to do on the server.
    }
  }
  await clearSession();
}
