// Anti-cheating for tests and homework screens.
//
// While such a screen is open:
// - Android: screenshots and screen recording are blocked (FLAG_SECURE), and
//   the recent-apps preview is blank.
// - iOS: screenshots and screen recording show an empty screen; the app
//   switcher preview is blurred; a screenshot attempt shows a warning.
// - Leaving the app (switching to a browser or a chat) shows a warning when
//   the student comes back.
// Nothing is sent to the server: the backend has no place for it yet.
import { useIsFocused } from "@react-navigation/native";
import * as ScreenCapture from "expo-screen-capture";
import { useEffect, useRef } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLanguage } from "../i18n/LanguageContext";
import { space, useStyles, useTheme } from "../theme";
import { showToast } from "./Toast";

const native = Platform.OS === "ios" || Platform.OS === "android";

// Several guarded screens can be open at once (task → hand-in): the iOS
// app-switcher blur stays on until the last of them closes.
let blurUsers = 0;
function blurOn() {
  blurUsers += 1;
  if (blurUsers === 1) ScreenCapture.enableAppSwitcherProtectionAsync(0.9).catch(() => {});
}
function blurOff() {
  blurUsers = Math.max(0, blurUsers - 1);
  if (blurUsers === 0) ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
}

// The camera or gallery for a hand-in also sends the app to the background;
// call this right before opening them so it doesn't count as leaving.
let leaveExpected = false;
export function expectLeave() {
  leaveExpected = true;
}

// Pasting a ready answer: more than this many characters added at once.
export const PASTE_JUMP = 25;

export function useExamGuard(key, enabled = true) {
  const focused = useIsFocused();
  const { t } = useLanguage();
  const active = enabled && focused && native;
  const left = useRef(false);

  useEffect(() => {
    if (!active) return undefined;
    const guardKey = `exam-${key}`;
    ScreenCapture.preventScreenCaptureAsync(guardKey).catch(() => {});
    if (Platform.OS === "ios") blurOn();

    // Android blocks the screenshot itself; iOS can only tell us about it.
    const shots =
      Platform.OS === "ios"
        ? ScreenCapture.addScreenshotListener(() => showToast(t("guardScreenshot"), "error"))
        : null;

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "background") left.current = true;
      if (state === "active" && left.current) {
        left.current = false;
        if (leaveExpected) leaveExpected = false;
        else showToast(t("guardLeftApp"), "error");
      }
      if (state === "active") leaveExpected = false;
    });

    return () => {
      ScreenCapture.allowScreenCaptureAsync(guardKey).catch(() => {});
      if (Platform.OS === "ios") blurOff();
      shots?.remove();
      appState.remove();
      left.current = false;
    };
  }, [active, key, t]);
}

// Small line under the title so students know why screenshots don't work.
export function GuardNotice() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  if (!native) return null;
  return (
    <View style={styles.row}>
      <Ionicons name="shield-checkmark-outline" size={16} color={colors.textSecondary} />
      <Text style={styles.text}>{t("guardNotice")}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  text: { flex: 1, fontSize: 13, lineHeight: 18, fontFamily: "Inter_500Medium", color: c.textSecondary },
});
