import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { clearHomeCache } from "./home/homeCache";

// The session lives in two places: the login tokens in the phone's secure
// storage (Keychain / Keystore), everything else (user, centers, chosen
// center) in AsyncStorage. The web build has no secure storage and keeps the
// tokens in AsyncStorage.
const KEY = "yagona.session";
const TOKENS_KEY = "yagona.tokens";
const TOKEN_FIELDS = ["access", "refresh"];
const secure = Platform.OS !== "web";

async function readTokens() {
  try {
    const raw = secure ? await SecureStore.getItemAsync(TOKENS_KEY) : await AsyncStorage.getItem(TOKENS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function writeTokens(tokens) {
  const value = JSON.stringify(tokens);
  if (secure) await SecureStore.setItemAsync(TOKENS_KEY, value);
  else await AsyncStorage.setItem(TOKENS_KEY, value);
}

async function deleteTokens() {
  if (secure) await SecureStore.deleteItemAsync(TOKENS_KEY).catch(() => {});
  else await AsyncStorage.removeItem(TOKENS_KEY);
}

// The session is read from storage once and then kept in memory. Every API
// request asks for it, and on a real iPhone each Keychain read is slow; read
// one after another through the queue below, they used to hold back every
// request after login for seconds.
let cache = null;
let loaded = false;

function copy(session) {
  return session ? JSON.parse(JSON.stringify(session)) : null;
}

async function readSession() {
  if (loaded) return copy(cache);
  cache = await readStoredSession();
  loaded = true;
  return copy(cache);
}

async function readStoredSession() {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return null;
  let rest;
  try {
    rest = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!rest || typeof rest !== "object") return null;
  // Older app versions kept the tokens in plain AsyncStorage: move them.
  if (rest.access || rest.refresh) {
    const moved = { access: rest.access || null, refresh: rest.refresh || null };
    TOKEN_FIELDS.forEach((field) => delete rest[field]);
    await writeTokens(moved);
    await AsyncStorage.setItem(KEY, JSON.stringify(rest));
    return { ...rest, ...moved };
  }
  const tokens = await readTokens();
  return { ...rest, access: tokens?.access || null, refresh: tokens?.refresh || null };
}

function splitSession(session) {
  const rest = { ...(session || {}) };
  const tokens = { access: rest.access || null, refresh: rest.refresh || null };
  TOKEN_FIELDS.forEach((field) => delete rest[field]);
  return { rest, tokens };
}

// Writes only what changed: picking a center or saving the student id must
// not rewrite the tokens in the Keychain every time.
async function writeSession(session) {
  const next = splitSession(session);
  const prev = loaded && cache ? splitSession(cache) : null;
  if (!prev || JSON.stringify(prev.tokens) !== JSON.stringify(next.tokens)) {
    await writeTokens(next.tokens);
  }
  const restJson = JSON.stringify(next.rest);
  if (!prev || JSON.stringify(prev.rest) !== restJson) {
    await AsyncStorage.setItem(KEY, restJson);
  }
  cache = copy({ ...next.rest, ...next.tokens });
  loaded = true;
}

// Every read and write goes through one queue, so a slow screen can never
// write back an old copy over tokens that were just refreshed.
let queue = Promise.resolve();
function serial(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

export function loadSession() {
  return serial(readSession);
}

export function saveSession(session) {
  return serial(() => writeSession(session));
}

// Changes only the given fields of the latest stored session. Use this
// instead of load → change → save, which can lose a token refresh made in
// between. `patch` is an object or a function of the current session.
export function updateSession(patch) {
  return serial(async () => {
    const current = await readSession();
    if (!current) return null;
    const changes = typeof patch === "function" ? patch(current) : patch;
    const next = { ...current, ...changes };
    await writeSession(next);
    return next;
  });
}

export function clearSession() {
  return serial(async () => {
    await AsyncStorage.removeItem(KEY);
    await deleteTokens();
    // The saved home screen belongs to the account that is signing out.
    await clearHomeCache();
    cache = null;
    loaded = true;
  });
}
