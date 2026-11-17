// 3.3 «Присутствие»: full navy lesson mode. Every student has four visible
// status buttons (Был / Опоздал / Уважит. / Не был) — no hidden gestures.
// «Остальные пришли» fills the rest in one touch, one button saves.
// A «?» help sheet explains the three steps and opens by itself the first time.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, ProgressBar } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { motionOff, PressableScale } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { statusColor } from "../components";
import { tooEarlyToMark } from "../data";
import { HelpButton, HelpSheet, MAX_CONTENT, useHelp, useLayout } from "../help";
import { useTeacher } from "../TeacherProvider";

const ORDER = ["present", "late", "excused", "absent"];
const ICONS = {
  present: "checkmark-circle",
  late: "time",
  excused: "document-text",
  absent: "close-circle",
};

export default function TeacherLessonScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const layout = useLayout();
  const help = useHelp("attendance");
  const { view, refresh } = useTeacher();
  const id = route.params?.id;
  const known = view?.lessons.find((l) => l.id === id);
  const [lesson, setLesson] = useState(known || null);
  const [marks, setMarks] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [info, existing] = await Promise.all([
          known ? Promise.resolve(known) : api.get(`/lessons/${id}`),
          api.get(`/lessons/${id}/attendance`),
        ]);
        if (cancelled) return;
        setLesson((prev) => prev || { ...info, startsAt: new Date(info.starts_at), endsAt: new Date(info.ends_at) });
        setMarks(Object.fromEntries((existing || []).map((m) => [m.student, m.status])));
      } catch (e) {
        if (!cancelled) setError(e?.message || t("homeLoadError"));
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const students = useMemo(() => (lesson && view ? view.roster(lesson.group) : []), [lesson, view]);
  const counts = useMemo(() => {
    const out = { present: 0, late: 0, excused: 0, absent: 0 };
    students.forEach((s) => {
      if (marks[s.id]) out[marks[s.id]] += 1;
    });
    return out;
  }, [students, marks]);
  const total = students.length;
  const unset = students.filter((s) => !marks[s.id]).length;
  const marked = total - unset;

  // Tapping the chosen status again clears it.
  const setStatus = (studentId, status) =>
    setMarks((prev) => {
      const next = { ...prev };
      if (next[studentId] === status) delete next[studentId];
      else next[studentId] = status;
      return next;
    });

  const restCame = () =>
    setMarks((prev) => {
      const next = { ...prev };
      students.forEach((s) => {
        if (!next[s.id]) next[s.id] = "present";
      });
      return next;
    });

  const clearAll = () => setMarks({});

  const early = lesson ? tooEarlyToMark(lesson.startsAt) : false;

  const save = async () => {
    const entries = students.filter((s) => marks[s.id]).map((s) => ({ student: s.id, status: marks[s.id] }));
    if (!entries.length) {
      toast(t("t_markSomeone"), "info");
      return;
    }
    setSaving(true);
    try {
      await api.put(`/lessons/${id}/attendance`, { entries });
      toast(t("t_attendanceSaved"), "success");
      refresh();
      // 3.5 «Итог урока»: what happened in this lesson.
      navigation.replace("LessonSummary", {
        id,
        marks: Object.fromEntries(entries.map((e) => [e.student, e.status])),
        lesson: { group: lesson.group, group_name: lesson.group_name, starts_at: lesson.starts_at, ends_at: lesson.ends_at },
      });
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setSaving(false);
    }
  };

  const column = [styles.column, { paddingHorizontal: layout.gutter }];

  const helpSteps = [
    { icon: "hand-left-outline", tone: "blue", title: t("tp_attHelp1Title"), body: t("tp_attHelp1") },
    { icon: "checkmark-done", tone: "teal", title: t("tp_attHelp2Title"), body: t("tp_attHelp2") },
    { icon: "cloud-upload-outline", tone: "teal", title: t("tp_attHelp3Title"), body: t("tp_attHelp3") },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={[styles.header, column]}>
        <Pressable hitSlop={6} onPress={() => navigation.goBack()} style={styles.close} accessibilityRole="button" accessibilityLabel={t("back")}>
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={1}>
            {t("t_attendance")}
          </Text>
          {lesson ? (
            <Text style={styles.sub} numberOfLines={1}>
              {[lesson.group_name, `${formatDayMonth(lesson.startsAt, language)} · ${formatClock(lesson.startsAt)}`, lesson.room_name]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          ) : null}
        </View>
        <HelpButton dark onPress={help.open} />
      </View>

      {!loaded ? (
        <ActivityIndicator color="#FFFFFF" style={{ marginTop: space[8] }} />
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.sub}>{error}</Text>
        </View>
      ) : (
        <>
          <ScrollView style={styles.flex} contentContainerStyle={[column, styles.scroll]} showsVerticalScrollIndicator={false}>
            {/* How far along: one big line and a bar, then the four totals. */}
            <View style={styles.summary}>
              <View style={styles.summaryTop}>
                <Text style={styles.summaryTitle}>{t("tp_markedOf", { n: marked, total })}</Text>
                {marked === total && total > 0 ? <Ionicons name="checkmark-circle" size={22} color={colors.teal} /> : null}
              </View>
              <ProgressBar value={total ? marked / total : 0} color={colors.teal} height={8} />
              <View style={styles.counters}>
                {ORDER.map((status) => (
                  <View key={status} style={styles.counter}>
                    <View style={[styles.counterDot, { backgroundColor: statusColor(colors, status) }]} />
                    <Text style={styles.counterValue}>{counts[status]}</Text>
                    <Text style={styles.counterLabel} numberOfLines={1}>
                      {t(`tp_short_${status}`)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {early ? (
              <View style={styles.early}>
                <Ionicons name="time-outline" size={22} color={colors.amber} />
                <View style={styles.flex}>
                  <Text style={styles.earlyTitle}>{t("tp_tooEarlyTitle")}</Text>
                  <Text style={styles.sub}>{t("t_tooEarly")}</Text>
                </View>
              </View>
            ) : (
              <View style={styles.quick}>
                <View style={styles.flex}>
                  <PrimaryButton
                    tone="teal"
                    icon="checkmark-done"
                    title={unset ? `${t("tp_restCame")} · ${unset}` : t("tp_restCame")}
                    onPress={restCame}
                    disabled={!unset}
                  />
                </View>
                <Pressable
                  onPress={clearAll}
                  disabled={!marked}
                  style={[styles.clear, !marked && styles.disabled]}
                  accessibilityRole="button"
                  accessibilityLabel={t("tp_clear")}
                >
                  <Ionicons name="refresh" size={18} color="#FFFFFF" />
                  {!layout.compact ? <Text style={styles.clearText}>{t("tp_clear")}</Text> : null}
                </Pressable>
              </View>
            )}

            <View style={styles.list}>
              {students.length ? (
                students.map((s, i) => (
                  <StudentRow
                    key={s.id}
                    index={i + 1}
                    student={s}
                    status={marks[s.id]}
                    disabled={early}
                    inline={layout.wide}
                    onChange={(status) => setStatus(s.id, status)}
                  />
                ))
              ) : (
                <Text style={[styles.sub, { padding: space[4] }]}>{t("t_noStudents")}</Text>
              )}
            </View>
          </ScrollView>

          <View style={[styles.footer, column]}>
            {total && !early ? (
              <Text style={[styles.footerHint, { color: unset ? colors.amber : colors.teal }]}>
                {unset ? t("tp_notAllMarked", { count: unset }) : t("tp_allMarked")}
              </Text>
            ) : null}
            <PrimaryButton
              tone="teal"
              icon="checkmark"
              title={total ? t("tp_saveN", { n: marked, total }) : t("t_saveAttendance")}
              busy={saving}
              onPress={save}
              disabled={!marked || early}
            />
            {lesson ? (
              <Pressable
                onPress={() => navigation.navigate("NewHomework", { group: lesson.group, lesson: lesson.id })}
                style={styles.secondary}
                accessibilityRole="button"
              >
                <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.secondaryText}>{t("t_giveHomework")}</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      )}

      <HelpSheet visible={help.visible} onClose={help.close} title={t("tp_attHelpTitle")} steps={helpSteps} />
    </SafeAreaView>
  );
}

// One student: number, avatar and name, then the four status buttons.
// On narrow screens the buttons go under the name; on wide ones beside it.
function StudentRow({ index, student, status, disabled, inline, onChange }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <View style={[styles.row, inline && styles.rowInline, !status && !disabled && styles.rowUnset]}>
      <View style={[styles.who, inline && styles.whoInline]}>
        <Text style={styles.index}>{index}</Text>
        <Avatar name={student.full_name} size={36} color="#26388F" />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {student.full_name}
          </Text>
          <Text style={[styles.rowStatus, status && { color: statusColor(colors, status) }]} numberOfLines={1}>
            {status ? t(`t_st_${status}`) : t("tp_notMarked")}
          </Text>
        </View>
      </View>
      <View style={[styles.picker, inline && styles.pickerInline]} accessibilityRole="radiogroup">
        {ORDER.map((option) => {
          const on = status === option;
          const tint = statusColor(colors, option);
          return (
            <StatusOption
              key={option}
              on={on}
              tint={tint}
              icon={ICONS[option]}
              label={t(`tp_short_${option}`)}
              disabled={disabled}
              onPress={() => onChange(option)}
              accessibilityLabel={`${student.full_name}: ${t(`t_st_${option}`)}`}
            />
          );
        })}
      </View>
    </View>
  );
}

// One status button. When chosen, its colour fills in, the icon pops and a
// ring ripples out — a clear "done" without reading anything.
function StatusOption({ on, tint, icon, label, disabled, onPress, accessibilityLabel }) {
  const styles = useStyles(makeStyles);
  const fill = useRef(new Animated.Value(on ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const ripple = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    // No animation for marks loaded from the server.
    if (first.current || motionOff()) {
      first.current = false;
      fill.setValue(on ? 1 : 0);
      return;
    }
    Animated.timing(fill, { toValue: on ? 1 : 0, duration: 180, useNativeDriver: true }).start();
    if (on) {
      pop.setValue(0.6);
      ripple.setValue(0);
      Animated.parallel([
        Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 14 }),
        Animated.timing(ripple, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
    }
  }, [on, fill, pop, ripple]);

  return (
    <PressableScale
      scaleTo={0.92}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={accessibilityLabel}
      style={[styles.option, styles.optionOff, on && { borderColor: tint }, disabled && styles.disabled]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.optionFill, { backgroundColor: tint, opacity: fill }]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.optionFill,
          styles.optionRipple,
          {
            borderColor: tint,
            opacity: ripple.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
            transform: [{ scale: ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }],
          },
        ]}
      />
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Ionicons name={on ? icon : `${icon}-outline`} size={18} color={on ? "#FFFFFF" : tint} />
      </Animated.View>
      <Text style={[styles.optionText, on && styles.optionTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {label}
      </Text>
    </PressableScale>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.navy },
  optionFill: { ...StyleSheet.absoluteFillObject, borderRadius: radius.m - 1.5 },
  optionRipple: { backgroundColor: "transparent", borderWidth: 2 },
  column: { width: "100%", maxWidth: MAX_CONTENT, alignSelf: "center" },
  center: { padding: space[6], alignItems: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: space[3], paddingTop: space[3] },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { ...type.h2, color: "#FFFFFF" },
  sub: { ...type.bodySmall, color: "rgba(255,255,255,0.72)" },
  scroll: { paddingTop: space[4], paddingBottom: space[6], gap: space[3] },

  summary: {
    padding: space[4],
    gap: space[3],
    borderRadius: radius.xl,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  summaryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  summaryTitle: { ...type.h3, color: "#FFFFFF", flexShrink: 1 },
  counters: { flexDirection: "row", gap: space[2] },
  counter: { flex: 1, alignItems: "center", gap: 2 },
  counterDot: { width: 8, height: 8, borderRadius: 4 },
  counterValue: { ...type.h3, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  counterLabel: { ...type.caption, color: "rgba(255,255,255,0.7)" },

  early: {
    flexDirection: "row",
    gap: space[3],
    alignItems: "center",
    padding: space[4],
    borderRadius: radius.l,
    backgroundColor: "rgba(232,146,12,0.16)",
    borderWidth: 1,
    borderColor: "rgba(232,146,12,0.45)",
  },
  earlyTitle: { ...type.body, fontFamily: "Inter_700Bold", color: "#FFFFFF" },

  quick: { flexDirection: "row", gap: space[2] },
  rest: {
    flex: 1,
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.l,
    backgroundColor: c.teal,
  },
  restText: { ...type.button, fontSize: 15, color: "#FFFFFF", flexShrink: 1 },
  clear: {
    minHeight: 50,
    minWidth: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: space[4],
    borderRadius: radius.l,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  clearText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  disabled: { opacity: 0.4 },

  list: { gap: space[2] },
  row: {
    gap: space[3],
    padding: space[3],
    borderRadius: radius.l,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  rowInline: { flexDirection: "row", alignItems: "center" },
  // Not marked yet: an amber edge shows who is left.
  rowUnset: { borderLeftWidth: 4, borderLeftColor: c.amber },
  who: { flexDirection: "row", alignItems: "center", gap: space[3] },
  whoInline: { flex: 1, minWidth: 0 },
  index: { width: 18, textAlign: "center", ...type.caption, color: "rgba(255,255,255,0.45)" },
  name: { ...type.body, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  rowStatus: { ...type.caption, color: "rgba(255,255,255,0.5)" },
  picker: { flexDirection: "row", gap: 6 },
  pickerInline: { width: 380 },
  option: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: 2,
    paddingVertical: 6,
    borderRadius: radius.m,
    borderWidth: 1.5,
  },
  optionOff: { backgroundColor: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.16)" },
  optionText: { fontSize: 12, lineHeight: 15, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.85)" },
  optionTextOn: { color: "#FFFFFF", fontFamily: "Inter_700Bold" },

  footer: { paddingTop: space[3], paddingBottom: space[2], gap: space[2], borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  footerHint: { ...type.caption, textAlign: "center" },
  secondary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: space[2] },
  secondaryText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
});
