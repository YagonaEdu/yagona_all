// 6.3 «Новый экзамен» (Figma), adapted to the server's word exams
// (/vocab-exams): questions are built by the server from a word list, so the
// teacher picks the list and the rules instead of writing questions by hand.
// Three steps: settings, questions, publishing.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Card, EmptyState, Field, IconButton, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { FadeIn, PressableScale } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption } from "../components";
import { addDays, getAll } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

const MODES = ["choice", "typing", "mixed"];
const DIRECTIONS = ["term_to_translation", "translation_to_term", "both"];
const TIMERS = [5, 10, 15, 20, 30];
const PASS = [50, 60, 70, 80, 90];
const ATTEMPTS = [1, 2, 3, null];

// A word list fits a group when it belongs to that group, or to its course with no group.
export function listFits(list, group) {
  if (!group) return false;
  if (list.group) return list.group === group.id;
  if (list.course) return list.course === group.course;
  return true;
}

function at(date, hours, minutes = 0) {
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

export default function NewExamScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const groups = view?.groups || [];
  // Editing an existing exam fills the same three steps with its values.
  const exam = route.params?.exam || null;
  const [step, setStep] = useState(1);
  const [lists, setLists] = useState(null);
  const [group, setGroup] = useState(exam?.group || route.params?.group || groups[0]?.id || null);
  const [listId, setListId] = useState(exam?.list || route.params?.list || null);
  const [title, setTitle] = useState(exam?.title || "");
  const [mode, setMode] = useState(exam?.mode || "mixed");
  const [direction, setDirection] = useState(exam?.direction || "both");
  const [count, setCount] = useState(exam?.questions_count || 20);
  const [minutes, setMinutes] = useState(exam ? Math.max(1, Math.round(exam.time_limit_sec / 60)) : 10);
  const [pass, setPass] = useState(exam?.pass_score ?? 70);
  const [attempts, setAttempts] = useState(exam ? exam.attempts_allowed : 1);
  const [shuffle, setShuffle] = useState(exam ? exam.shuffle : true);
  const [opens, setOpens] = useState(exam?.opens_at ? "keep" : "now");
  const [closes, setCloses] = useState(exam ? (exam.closes_at ? "keep" : "none") : "week");
  const [busy, setBusy] = useState(false);

  // Read again on focus: a list made from this screen comes back here.
  useFocusEffect(
    useCallback(() => {
      getAll("/vocab-lists")
        .then(setLists)
        .catch(() => setLists((prev) => prev || []));
    }, []),
  );

  const groupObj = view?.groupsById[group];
  const fitting = useMemo(() => (lists || []).filter((l) => listFits(l, groupObj)), [lists, groupObj]);
  const list = fitting.find((l) => l.id === listId) || null;
  const words = list?.word_count || 0;
  const maxCount = Math.max(1, Math.min(words || 50, 50));

  // Pick the first fitting list and keep the count inside the list size.
  useEffect(() => {
    // Wait for the lists: before they arrive nothing "fits", and the chosen list would be lost.
    if (lists && !fitting.some((l) => l.id === listId)) setListId(fitting[0]?.id || null);
  }, [lists, fitting, listId]);
  useEffect(() => {
    if (count > maxCount) setCount(maxCount);
  }, [count, maxCount]);

  const now = new Date();
  const keepLabel = (iso) => (iso ? `${formatDayMonth(new Date(iso), language)}, ${formatClock(new Date(iso))}` : t("t_exNow"));
  const opensOptions = [
    ...(exam?.opens_at ? [{ key: "keep", label: keepLabel(exam.opens_at), date: new Date(exam.opens_at) }] : []),
    { key: "now", label: t("t_exNow"), date: null },
    { key: "tomorrow", label: `${t("t_tomorrow")}, 09:00`, date: at(addDays(now, 1), 9) },
  ];
  const opensAt = opensOptions.find((o) => o.key === opens)?.date || null;
  const base = opensAt || now;
  const closesOptions = [
    ...(exam?.closes_at ? [{ key: "keep", label: keepLabel(exam.closes_at), date: new Date(exam.closes_at) }] : []),
    { key: "day", label: t("t_exInDay"), date: addDays(base, 1) },
    { key: "three", label: t("t_exIn3Days"), date: addDays(base, 3) },
    { key: "week", label: t("t_inWeek"), date: addDays(base, 7) },
    { key: "none", label: t("t_noDue"), date: null },
  ];
  const closesAt = closesOptions.find((o) => o.key === closes)?.date || null;
  const needsFour = mode !== "typing" && words > 0 && words < 4;

  const next = () => {
    if (step === 1) {
      if (!group) return toast(t("t_pickGroup"), "info");
      if (!list) return toast(t("t_exPickList"), "info");
      if (!words) return toast(t("t_exListEmpty"), "info");
    }
    if (step === 2 && needsFour) return toast(t("t_exNeedFour"), "info");
    setStep((s) => Math.min(3, s + 1));
  };

  const save = async (publish) => {
    setBusy(true);
    try {
      const body = {
        list: list.id,
        group,
        title: title.trim() || `${list.title} · ${t("t_exam").toLowerCase()}`,
        mode,
        direction,
        questions_count: count,
        time_limit_sec: minutes * 60,
        opens_at: opensAt ? opensAt.toISOString() : null,
        closes_at: closesAt ? closesAt.toISOString() : null,
        attempts_allowed: attempts,
        pass_score: pass,
        shuffle,
        is_published: publish,
      };
      if (exam) {
        await api.patch(`/vocab-exams/${exam.id}`, body);
        toast(t("t_saved"), "success");
        navigation.goBack();
        return;
      }
      const created = await api.post("/vocab-exams", body);
      toast(publish ? t("t_exPublished") : t("t_exSaved"), "success");
      navigation.replace("ExamResults", { id: created.id });
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const steps = [t("t_exStepSettings"), t("t_exStepQuestions"), t("t_exStepPublish")];

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton icon={step > 1 ? "chevron-back" : "close"} onPress={() => (step > 1 ? setStep(step - 1) : navigation.goBack())} label={t("back")} />
        <View style={styles.flex}>
          <Text style={styles.title}>{exam ? t("t_exEdit") : t("t_newExam")}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {[groupObj?.name, list?.title].filter(Boolean).join(" · ") || " "}
          </Text>
        </View>
      </View>

      <View style={styles.stepper}>
        {steps.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const on = n === step;
          return (
            <View key={label} style={styles.stepItem}>
              <View style={[styles.stepDot, done && styles.stepDone, on && styles.stepOn]}>
                {done ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : <Text style={[styles.stepNum, on && { color: "#FFFFFF" }]}>{n}</Text>}
              </View>
              <Text style={[styles.stepLabel, on && styles.stepLabelOn]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          );
        })}
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {step === 1 ? (
            <FadeIn key="s1" style={styles.gap}>
              <Caption title={t("t_group")} />
              <ChipRow
                options={groups.map((g) => ({ value: g.id, label: g.name }))}
                value={group}
                onChange={setGroup}
              />
              <Caption title={t("t_exWordList")} />
              {!lists ? <Skeleton height={80} /> : null}
              {lists && !fitting.length ? <EmptyState icon="book-outline" title={t("t_exNoLists")} body={t("t_exNoListsBody")} /> : null}
              {lists && !exam ? (
                <Pressable onPress={() => navigation.navigate("VocabListEdit", { group })} style={styles.secondary} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t("t_exMakeList")}</Text>
                </Pressable>
              ) : null}
              {fitting.length ? (
                <Card style={styles.list}>
                  {fitting.map((l, i) => {
                    const on = l.id === listId;
                    return (
                      <Pressable
                        key={l.id}
                        onPress={() => setListId(l.id)}
                        style={[styles.row, i < fitting.length - 1 && styles.rowLine]}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                      >
                        <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={22} color={on ? colors.teal : colors.textMuted} />
                        <View style={styles.flex}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {l.title}
                          </Text>
                          <Text style={styles.sub}>{[l.level, t("t_exWords", { count: l.word_count || 0 })].filter(Boolean).join(" · ")}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </Card>
              ) : null}
              <Field
                label={t("t_titleLabel")}
                value={title}
                onChangeText={setTitle}
                placeholder={list ? `${list.title} · ${t("t_exam").toLowerCase()}` : t("t_exTitlePlaceholder")}
              />
            </FadeIn>
          ) : null}

          {step === 2 ? (
            <FadeIn key="s2" style={styles.gap}>
              <Caption title={t("t_exQuestionType")} />
              <ChipRow options={MODES.map((m) => ({ value: m, label: t(`t_exMode_${m}`) }))} value={mode} onChange={setMode} />
              {needsFour ? <Text style={styles.warn}>{t("t_exNeedFour")}</Text> : null}
              <Caption title={t("t_exDirection")} />
              <ChipRow options={DIRECTIONS.map((d) => ({ value: d, label: t(`t_exDir_${d}`) }))} value={direction} onChange={setDirection} />

              <Card style={styles.list}>
                <View style={[styles.setRow, styles.rowLine]}>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{t("t_exQuestions")}</Text>
                    <Text style={styles.sub}>{t("t_exOfWords", { count: words })}</Text>
                  </View>
                  <Stepper value={count} min={1} max={maxCount} onChange={setCount} />
                </View>
                <View style={styles.setRow}>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{t("t_exShuffle")}</Text>
                  </View>
                  <Switch value={shuffle} onValueChange={setShuffle} trackColor={{ true: colors.blue, false: colors.track }} thumbColor="#FFFFFF" />
                </View>
              </Card>

              <Caption title={t("t_exTimer")} />
              <ChipRow options={TIMERS.map((m) => ({ value: m, label: t("t_minutesShort", { n: m }) }))} value={minutes} onChange={setMinutes} />
              <Caption title={t("t_exPassScore")} />
              <ChipRow options={PASS.map((p) => ({ value: p, label: `${p}%` }))} value={pass} onChange={setPass} />
              <Caption title={t("t_exAttempts")} />
              <ChipRow options={ATTEMPTS.map((a) => ({ value: a, label: a == null ? t("t_exUnlimited") : String(a) }))} value={attempts} onChange={setAttempts} />
            </FadeIn>
          ) : null}

          {step === 3 ? (
            <FadeIn key="s3" style={styles.gap}>
              <Caption title={t("t_exOpens")} />
              <ChipRow options={opensOptions.map((o) => ({ value: o.key, label: o.label }))} value={opens} onChange={setOpens} />
              <Caption title={t("t_exCloses")} />
              <ChipRow options={closesOptions.map((o) => ({ value: o.key, label: o.label }))} value={closes} onChange={setCloses} />

              <Card style={styles.summary}>
                <Text style={styles.summaryTitle}>{title.trim() || `${list?.title || ""} · ${t("t_exam").toLowerCase()}`}</Text>
                <Line icon="people-outline" text={[groupObj?.name, t("t_studentsCount", { count: view?.roster(group).length || 0 })].filter(Boolean).join(" · ")} />
                <Line icon="help-circle-outline" text={`${t("t_exQuestionsN", { count })} · ${t(`t_exMode_${mode}`)}`} />
                <Line icon="time-outline" text={`${t("t_minutesShort", { n: minutes })} · ${t("t_exPassAt", { pct: pass })}`} />
                <Line
                  icon="calendar-outline"
                  text={[
                    opensAt ? `${formatDayMonth(opensAt, language)}, ${formatClock(opensAt)}` : t("t_exNow"),
                    closesAt ? `${formatDayMonth(closesAt, language)}, ${formatClock(closesAt)}` : "∞",
                  ].join(" → ")}
                />
              </Card>
              <Text style={styles.sub}>{t("t_exPublishHint")}</Text>
            </FadeIn>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {step < 3 ? (
            <PrimaryButton tone="teal" title={t("t_exNext")} icon="arrow-forward" onPress={next} />
          ) : (
            <>
              {exam?.is_published ? (
                <PrimaryButton tone="teal" icon="checkmark" title={t("t_save")} busy={busy} onPress={() => save(true)} />
              ) : (
                <PrimaryButton tone="teal" icon="send" title={t("t_exPublish")} busy={busy} onPress={() => save(true)} />
              )}
              {!exam?.is_published ? (
                <Pressable onPress={() => save(false)} disabled={busy} style={styles.secondary} accessibilityRole="button">
                  <Text style={styles.secondaryText}>{t("t_exSaveDraft")}</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ChipRow({ options, value, onChange }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.wrap}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={String(o.value)}
            scaleTo={0.94}
            onPress={() => onChange(o.value)}
            style={[styles.chip, on && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Stepper({ value, min, max, onChange }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const step = (d) => onChange(Math.max(min, Math.min(max, value + d)));
  return (
    <View style={styles.stepperBox}>
      <Pressable hitSlop={6} onPress={() => step(-5)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="-5">
        <Ionicons name="remove" size={18} color={colors.textPrimary} />
      </Pressable>
      <Text style={styles.stepValue}>{value}</Text>
      <Pressable hitSlop={6} onPress={() => step(5)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="+5">
        <Ionicons name="add" size={18} color={colors.textPrimary} />
      </Pressable>
    </View>
  );
}

function Line({ icon, text }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={16} color={colors.textSecondary} />
      <Text style={[styles.sub, styles.flex]}>{text}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  header: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  title: { ...type.h2, color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  stepper: { flexDirection: "row", paddingHorizontal: space[5], paddingVertical: space[2] },
  stepItem: { flex: 1, alignItems: "center", gap: 4 },
  stepDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.softGray,
  },
  stepDone: { backgroundColor: c.teal },
  stepOn: { backgroundColor: c.navy },
  stepNum: { fontSize: 14, fontFamily: "Inter_700Bold", color: c.textSecondary },
  stepLabel: { ...type.caption, color: c.textSecondary },
  stepLabelOn: { fontFamily: "Inter_700Bold", color: c.textPrimary },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingBottom: space[6], paddingTop: space[2] },
  gap: { gap: space[3] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: { paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radius.m, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.navy, borderColor: c.navy },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: "#FFFFFF" },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  setRow: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3] },
  stepperBox: { flexDirection: "row", alignItems: "center", gap: space[2] },
  stepBtn: { width: 34, height: 34, borderRadius: 10, backgroundColor: c.softGray, alignItems: "center", justifyContent: "center" },
  stepValue: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary, minWidth: 32, textAlign: "center" },
  warn: { ...type.caption, color: c.amber },
  summary: { gap: space[2] },
  summaryTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  line: { flexDirection: "row", alignItems: "center", gap: space[2] },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3], gap: space[1] },
  secondary: { alignItems: "center", paddingVertical: space[2] },
  secondaryText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.teal },
});
