import { Linking } from "react-native";
import { showToast } from "./components/Toast";

// Opens a link without crashing when no app can handle it (for example
// tg:// when Telegram is not installed). Tries `fallback` next, then shows
// a short toast.
export async function openLink(url, fallback) {
  if (!url) return;
  try {
    await Linking.openURL(url);
    return;
  } catch {
    // fall through
  }
  if (fallback) {
    try {
      await Linking.openURL(fallback);
      return;
    } catch {
      // fall through
    }
  }
  showToast("Не удалось открыть ссылку", "error");
}

// Links typed by people (a student's homework link, a material URL) open only
// as web pages. Other schemes (javascript:, intent:, sms:, file:) could run
// code or start actions on the phone, so they are refused.
export function isWebLink(url) {
  return typeof url === "string" && /^https?:\/\/[^\s]+$/i.test(url.trim());
}

export async function openWebLink(url) {
  if (!isWebLink(url)) {
    showToast("Небезопасная ссылка", "error");
    return;
  }
  await openLink(url.trim());
}
