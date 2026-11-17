// Building blocks shared by the teacher screens: the navy header from the
// Figma teacher page, stat tiles and the attendance status colours.
import { Ionicons } from "@expo/vector-icons";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, IconButton, IconTile } from "../components/ui";
import { PrimaryButton } from "./BrandButton";
import { CountUp, PopIn, PressableScale } from "../components/motion";
import { formatWeekdayShort } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { addDays, isSameDay } from "./data";
import { COLUMN, MAX_FORM, MIN_TOUCH } from "../layout";

const FORM_COLUMN = { width: "100%", maxWidth: MAX_FORM, alignSelf: "center" };

export const STATUS_TONE = {
  present: "teal",
  late: "amber",
  excused: "blue",
  absent: "red",
};

export function statusColor(colors, status) {
  return { present: colors.teal, late: colors.amber, excused: colors.blue, absent: colors.red }[status] || colors.textMuted;
}

// Flat navy header at the top of the main teacher tabs (calm look: no gradient or arches).
export function TeacherHeader({ kicker, title, avatarName, avatarUri, avatarKey, onAvatar, right, stats, children }) {
  const styles = useStyles(makeStyles);
  return (
    <>
      {/* Pull-to-refresh / bounce reveals this navy fill, not an empty white gap. */}
      <View style={styles.heroBounce} pointerEvents="none" />
    <View style={styles.hero}>
      <SafeAreaView edges={["top"]} style={styles.heroInner}>
        <View style={styles.heroTop}>
          <View style={styles.flex}>
            {kicker ? <Text style={styles.kicker}>{kicker}</Text> : null}
            <Text style={styles.title} numberOfLines={2} accessibilityRole="header">
              {title}
            </Text>
          </View>
          {right}
          {onAvatar ? (
            <Pressable onPress={onAvatar} accessibilityRole="button" accessibilityLabel="profile" hitSlop={6}>
              <Avatar name={avatarName} size={44} uri={avatarUri} avatar={avatarKey} />
            </Pressable>
          ) : null}
        </View>
        {children}
        {stats?.length ? (
          <View style={styles.stats}>
            {stats.map((s) => (
              <Pressable
                key={s.label}
                onPress={s.onPress}
                disabled={!s.onPress}
                style={({ pressed }) => [styles.stat, pressed && { opacity: 0.8 }]}
              >
                {typeof s.value === "number" ? (
                  <CountUp value={s.value} style={styles.statValue} />
                ) : (
                  <Text style={styles.statValue}>{s.value ?? "—"}</Text>
                )}
                <Text style={styles.statLabel} numberOfLines={1}>
                  {s.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </SafeAreaView>
    </View>
    </>
  );
}

export function HeaderIcon({ icon, onPress, label }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.headerIcon} hitSlop={6}>
      <Ionicons name={icon} size={20} color="#FFFFFF" />
    </Pressable>
  );
}

export function ErrorBox({ onRetry }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <View style={styles.errorBox}>
      <IconTile icon="cloud-offline-outline" tone="red" size={56} />
      <Text style={styles.errorTitle}>{t("homeLoadError")}</Text>
      <Text style={styles.errorBody}>{t("homeLoadHint")}</Text>
      <PrimaryButton title={t("tryAgain")} onPress={onRetry} />
    </View>
  );
}

// Small uppercase section caption, as in the Figma lists («СЕЙЧАС», «ТРЕБУЕТ ВНИМАНИЯ»).
export function Caption({ title, action, onAction }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.captionRow}>
      <Text style={styles.caption}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text style={styles.captionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// Plain header for the inner teacher screens: back button, title, one line under it.
export function StackHeader({ title, sub, onBack, icon = "chevron-back", right }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <View style={styles.stackHeader}>
      <IconButton icon={icon} onPress={onBack} label={t("back")} />
      <View style={styles.flex}>
        <Text style={styles.stackTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </Text>
        {sub ? (
          <Text style={styles.stackSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

// A full-screen form opened as a sheet: a close button and title on top, the
// fields in a scroll that stays above the keyboard, the actions at the bottom.
export function FormShell({ title, sub, onClose, footer, children }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <SafeAreaView style={styles.formSafe} edges={["top", "bottom"]}>
      <View style={styles.stackHeader}>
        <IconButton icon="close" onPress={onClose} label={t("close")} />
        <View style={styles.flex}>
          <Text style={styles.stackTitle} numberOfLines={1} accessibilityRole="header">
            {title}
          </Text>
          {sub ? (
            <Text style={styles.stackSub} numberOfLines={1}>
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {footer ? <View style={styles.formFooter}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// One choice from a few options, as chips (group, type, level…).
export function ChoiceChips({ options, value, onChange }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.choiceWrap}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={String(o.value)}
            scaleTo={0.94}
            onPress={() => onChange(o.value)}
            style={[styles.choice, on && styles.choiceOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.choiceText, on && styles.choiceTextOn]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

// Seven days from Monday: the day number, a short weekday and a dot when there are lessons.
export function WeekStrip({ monday, selected, onSelect, countOf, dark }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { language } = useLanguage();
  const today = new Date();
  return (
    <View style={styles.week}>
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        const on = selected && isSameDay(day, selected);
        const isToday = isSameDay(day, today);
        const n = countOf ? countOf(day) : 0;
        return (
          <PressableScale
            key={i}
            scaleTo={0.92}
            onPress={() => onSelect?.(day)}
            accessibilityRole="button"
            accessibilityState={{ selected: !!on }}
            style={[styles.weekDay, dark && styles.weekDayDark, on && styles.weekDayOn]}
          >
            <Text style={[styles.weekName, dark && styles.weekNameDark, on && styles.weekTextOn]}>
              {formatWeekdayShort(day, language)}
            </Text>
            <Text style={[styles.weekNum, dark && styles.weekNumDark, isToday && !on && { color: colors.teal }, on && styles.weekTextOn]}>
              {day.getDate()}
            </Text>
            <PopIn delay={i * 40}>
              <View style={[styles.weekDot, { backgroundColor: n ? (on ? "#FFFFFF" : colors.teal) : "transparent" }]} />
            </PopIn>
          </PressableScale>
        );
      })}
    </View>
  );
}

const makeStyles = (c) => ({
  formSafe: { flex: 1, backgroundColor: c.background },
  // Forms read best in a narrow column, even on a tablet.
  formContent: { ...FORM_COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[6], gap: space[3] },
  formFooter: { ...FORM_COLUMN, paddingHorizontal: space[5], paddingVertical: space[3], gap: space[1] },
  choiceWrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  choice: { minHeight: MIN_TOUCH, justifyContent: "center", paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radius.m, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  choiceOn: { backgroundColor: c.navy, borderColor: c.navy },
  choiceText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  choiceTextOn: { color: "#FFFFFF" },
  stackHeader: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  stackTitle: { ...type.h2, color: c.textPrimary },
  stackSub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  week: { flexDirection: "row", gap: 6 },
  weekDay: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: space[2],
    borderRadius: radius.m,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  weekDayDark: { backgroundColor: "rgba(255,255,255,0.1)", borderColor: "transparent" },
  weekDayOn: { backgroundColor: c.teal, borderColor: c.teal },
  weekName: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  weekNameDark: { color: "rgba(255,255,255,0.7)" },
  weekNum: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  weekNumDark: { color: "#FFFFFF" },
  weekTextOn: { color: "#FFFFFF" },
  weekDot: { width: 5, height: 5, borderRadius: 3 },
  flex: { flex: 1, minWidth: 0 },
  heroBounce: { position: "absolute", left: 0, right: 0, top: -1000, height: 1000, backgroundColor: c.navy },
  hero: {
    backgroundColor: c.navy,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: "hidden",
  },
  // The navy band stays full width; what is on it lines up with the content column.
  heroInner: { ...COLUMN, paddingHorizontal: space[5], paddingBottom: space[5], gap: space[3] },
  heroTop: { flexDirection: "row", alignItems: "center", gap: space[3], paddingTop: space[3] },
  kicker: { ...type.bodySmall, color: "rgba(255,255,255,0.75)" },
  title: { ...type.h1, color: "#FFFFFF" },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  stats: { flexDirection: "row", gap: space[2], marginTop: space[1] },
  stat: {
    flex: 1,
    borderRadius: radius.l,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: space[3],
    paddingVertical: space[3],
  },
  statValue: { ...type.h2, color: "#FFFFFF" },
  statLabel: { ...type.caption, color: "rgba(255,255,255,0.75)" },
  errorBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[3], padding: space[6] },
  errorTitle: { ...type.h2, color: c.textPrimary, textAlign: "center" },
  errorBody: { ...type.bodySmall, color: c.textSecondary, textAlign: "center" },
  captionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: space[1] },
  caption: { fontSize: 12, letterSpacing: 0.8, fontFamily: "Inter_700Bold", color: c.textSecondary, textTransform: "uppercase" },
  captionAction: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.teal },
});
