import Constants from "expo-constants";
import { Platform } from "react-native";

function isLanHost(host) {
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1") return false;
  if (
    host.includes("exp.direct") ||
    host.includes("exp.host") ||
    host.includes("ngrok") ||
    host.includes("tunnel")
  ) {
    return false;
  }
  return true;
}

function hostFromUri(uri) {
  if (!uri) return "";
  const cleaned = String(uri)
    .replace(/^https?:\/\//, "")
    .replace(/^exp:\/\//, "");
  return cleaned.split(":")[0].split("/")[0];
}

function metroLanHost() {
  const extras = Constants.expoGoConfig || {};
  const candidates = [
    hostFromUri(Constants.expoConfig?.hostUri),
    hostFromUri(extras.debuggerHost),
    hostFromUri(extras.developer?.host),
    hostFromUri(Constants.linkingUri),
  ];
  return candidates.find(isLanHost) || "";
}

function defaultOrigin() {
  if (process.env.EXPO_PUBLIC_API_URL) {
    return process.env.EXPO_PUBLIC_API_URL.replace(/\/$/, "");
  }
  const lan = metroLanHost();
  if (lan) return `http://${lan}:8000`;
  if (Platform.OS === "android") return "http://10.0.2.2:8000";
  return "http://127.0.0.1:8000";
}

// A release build talks to the server over https only. Plain http is for the
// dev LAN fallback (__DEV__) or a build that opts in with EXPO_PUBLIC_ALLOW_HTTP=1.
function checkedOrigin() {
  const origin = defaultOrigin();
  const allowHttp = process.env.EXPO_PUBLIC_ALLOW_HTTP === "1";
  if (!__DEV__ && !allowHttp && !/^https:\/\//i.test(origin)) {
    throw new Error(
      "Yagona: в релизной сборке адрес сервера должен начинаться с https:// (EXPO_PUBLIC_API_URL). Сейчас: " + origin,
    );
  }
  return origin;
}

export const API_ORIGIN = checkedOrigin();
export const API_BASE = `${API_ORIGIN}/api/v1`;
