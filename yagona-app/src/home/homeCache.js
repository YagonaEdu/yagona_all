import AsyncStorage from "@react-native-async-storage/async-storage";
import { buildHomeView } from "./buildHomeView";

// The last good home-screen data, so the next launch shows it at once and
// refreshes from the server in the background. It belongs to one account in
// one center and is removed on sign-out (session.clearSession).
export const HOME_CACHE_KEY = "yagona.homeCache.v1";

function ownerKey(user, tenantId) {
  return `${user?.id || user?.phone || user?.email || "?"}@${tenantId || "-"}`;
}

function hasErrors(sources) {
  if (Object.values(sources.errors || {}).some(Boolean)) return true;
  return Object.values(sources.study || {}).some((list) => list?.error);
}

export async function saveHomeCache({ sources, tenantId, memberships }) {
  // A load with any failed list is not kept: the cache must never replay a broken screen.
  if (!sources?.user || hasErrors(sources)) return;
  try {
    const { now, ...rest } = sources;
    await AsyncStorage.setItem(
      HOME_CACHE_KEY,
      JSON.stringify({ owner: ownerKey(sources.user, tenantId), tenantId, memberships, sources: rest }),
    );
  } catch {
    // Full storage only means the next launch loads from the server.
  }
}

export async function loadHomeCache(session) {
  try {
    const raw = await AsyncStorage.getItem(HOME_CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (!session?.user || cached.owner !== ownerKey(session.user, session.tenantId)) return null;
    const sources = { ...cached.sources, now: new Date(), errors: {} };
    return { sources, view: buildHomeView(sources), tenantId: cached.tenantId, memberships: cached.memberships };
  } catch {
    return null;
  }
}

export async function clearHomeCache() {
  try {
    await AsyncStorage.removeItem(HOME_CACHE_KEY);
  } catch {
    // Nothing to clean up.
  }
}
