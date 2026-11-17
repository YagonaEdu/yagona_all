// Helpers that make the teacher screens easy for a first-time user and fit
// any screen size:
//  - useLayout(): phone / small phone / tablet, and a centred content column;
//  - HelpButton + HelpSheet: a «?» button that opens «Как это работает» with
//    numbered steps; it also opens by itself the first time a screen is shown;
//  - scoreTone / levelOf: one colour rule for every percentage (80 / 60).
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { BottomSheet, IconTile } from "../components/ui";
import { BRAND, GradientFill, Ornament, PrimaryButton, Shine, usePress } from "./BrandButton";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../theme";

// The responsive rules live in src/layout.js (shared by every cabinet).
export { MAX_CONTENT, useLayout } from "../layout";

/* ---------- Colours for percentages ---------- */

export const GOOD = 80;
export const OK = 60;

export function scoreTone(pct) {
  if (pct == null) return "gray";
  if (pct >= GOOD) return "teal";
  if (pct >= OK) return "amber";
  return "red";
}

export function toneColor(colors, tone) {
  return { teal: colors.teal, amber: colors.amber, red: colors.red, blue: colors.blue }[tone] || colors.textMuted;
}

export function softToneColor(colors, tone) {
  return { teal: colors.softTeal, amber: colors.softAmber, red: colors.softRed, blue: colors.softBlue }[tone] || colors.softGray;
}

// "good" | "ok" | "weak" | "none" from a list of percentages (nulls ignored).
export function levelOf(values) {
  const known = values.filter((v) => v != null);
  if (!known.length) return { level: "none", avg: null };
  const avg = Math.round(known.reduce((s, v) => s + v, 0) / known.length);
  // One very low number is a reason to look, even when the average is fine.
  const worst = Math.min(...known);
  const level = avg >= GOOD && worst >= OK ? "good" : avg >= OK && worst >= 40 ? "ok" : "weak";
  return { level, avg };
}

export const LEVEL_TONE = { good: "teal", ok: "amber", weak: "red", none: "gray" };

/* ---------- «Как это работает» ---------- */

const SEEN_PREFIX = "yagona.teacherHelp.";

// Opens the help once per device for the given id; `open` / `close` for the «?» button.
export function useHelp(id, { auto = true } = {}) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!auto) return undefined;
    let cancelled = false;
    AsyncStorage.getItem(SEEN_PREFIX + id)
      .then((seen) => {
        if (!cancelled && seen !== "1") setVisible(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, auto]);
  const close = useCallback(() => {
    setVisible(false);
    AsyncStorage.setItem(SEEN_PREFIX + id, "1").catch(() => {});
  }, [id]);
  const open = useCallback(() => setVisible(true), []);
  return { visible, open, close };
}

// Round «?» button for a header. `dark` for the navy lesson screen.
export function HelpButton({ onPress, dark }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t("tp_help")}
      style={({ pressed }) => [styles.helpBtn, dark ? styles.helpBtnDark : styles.helpBtnLight, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="help" size={20} color={dark ? "#FFFFFF" : colors.textPrimary} />
    </Pressable>
  );
}

// steps: [{ icon, tone, title, body }]
export function HelpSheet({ visible, onClose, title, steps }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { height } = useWindowDimensions();
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerStyle={styles.steps} showsVerticalScrollIndicator={false}>
        {steps.map((step, i) => (
          <View key={step.title} style={styles.step}>
            <View>
              <IconTile icon={step.icon} tone={step.tone || "blue"} size={44} />
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
            </View>
            <View style={styles.flex}>
              <Text style={styles.stepTitle}>{step.title}</Text>
              <Text style={styles.stepBody}>{step.body}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
      <View style={styles.sheetFooter}>
        <PrimaryButton title={t("tp_gotIt")} icon="checkmark" onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

// Big tappable card that opens «Успеваемость учеников».
// Drawn like the logo: the leaves' blue-to-navy gradient, the girih star on
// the right that turns under the finger, the teal sphere as the icon badge.
export function ProgressLink({ onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { press, down, up } = usePress();
  const [size, setSize] = useState({ width: 0, height: 80 });
  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.975] });
  const spin = press.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] });
  const nudge = press.interpolate({ inputRange: [0, 1], outputRange: [0, 4] });
  const star = size.height * 1.7;
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={down}
      onPressOut={up}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
      accessibilityRole="button"
      accessibilityLabel={t("tp_progressTitle")}
      style={[styles.link, { transform: [{ scale }] }]}
    >
      <View style={styles.linkClip} pointerEvents="none">
        <GradientFill stops={BRAND.blue.stops} rx={20} highlight={0.16} />
        <Animated.View
          style={{ position: "absolute", width: star, height: star, right: -star * 0.3, top: (size.height - star) / 2, transform: [{ rotate: spin }] }}
        >
          <Ornament size={star} opacity={0.2} />
        </Animated.View>
        <Shine width={size.width} height={size.height} />
      </View>
      <View style={styles.linkIcon}>
        <GradientFill stops={BRAND.teal.stops} rx={14} highlight={0.3} />
        <Ionicons name="podium" size={22} color="#FFFFFF" />
      </View>
      <View style={styles.flex}>
        <Text style={styles.linkTitle}>{t("tp_progressTitle")}</Text>
        <Text style={styles.linkBody}>{t("tp_progressCard")}</Text>
      </View>
      <Animated.View style={{ transform: [{ translateX: nudge }] }}>
        <Ionicons name="chevron-forward" size={20} color={colors.onPrimary} />
      </Animated.View>
    </AnimatedPressable>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: 20,
    backgroundColor: "#143A9C",
    shadowColor: "#1E5FE6",
    shadowOpacity: c.scheme === "dark" ? 0.5 : 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  linkClip: { ...StyleSheet.absoluteFillObject, borderRadius: 20, overflow: "hidden" },
  linkIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  linkTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  linkBody: { ...type.caption, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.75)", marginTop: 2 },
  helpBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  helpBtnLight: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  helpBtnDark: { backgroundColor: "rgba(255,255,255,0.14)" },
  steps: { gap: space[4], paddingVertical: space[2] },
  step: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
  stepNum: {
    position: "absolute",
    right: -6,
    bottom: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: c.navy,
    borderWidth: 2,
    borderColor: c.background,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { fontSize: 11, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  stepTitle: { ...type.h3, color: c.textPrimary },
  stepBody: { ...type.bodySmall, color: c.textSecondary, marginTop: 2 },
  sheetFooter: { paddingTop: space[3], paddingBottom: space[2] },
});
