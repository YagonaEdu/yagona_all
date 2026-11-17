// 5.2 «Проверка свайпом» (Figma): one work at a time. Swipe right or press
// «Зачесть» to grade, swipe left or press «Вернуть» to send it back for rework.
// Built on React Native's own PanResponder and Animated, no extra packages.
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, EmptyState, ProgressBar } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { Confetti, PopIn, PressableScale, useEnter } from "../../components/motion";
import { openWebLink } from "../../openLink";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { MAX_FORM } from "../../layout";
import { StackHeader } from "../components";
import { useTeacher } from "../TeacherProvider";
import { quickScores } from "./BatchGradeScreen";
import { submittedLabel } from "./TeacherReviewScreen";

const SWIPE = 110;
const REWORK_KEYS = ["t_rwRedo", "t_rwMore", "t_rwFile"];

export default function SwipeGradeScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view, refresh } = useTeacher();
  const homeworkId = route.params?.homework;
  const groupId = route.params?.group;
  const [items] = useState(() =>
    (view?.queue || []).filter((s) => (!homeworkId || s.homework === homeworkId) && (!groupId || s.group === groupId)),
  );
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(undefined);
  const [rework, setRework] = useState(REWORK_KEYS[0]);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState({ graded: 0, returned: 0 });
  const x = useRef(new Animated.Value(0)).current;
  const work = items[index];
  const options = quickScores(work?.max_score);
  const chosen = score === undefined ? (options[0] ?? null) : score;

  // Latest values for the pan handlers, which are created once.
  const live = useRef({});
  live.current = { work, chosen, rework, busy };

  const next = () => {
    x.setValue(0);
    setScore(undefined);
    setIndex((i) => i + 1);
  };

  const act = async (kind) => {
    const { work: w, chosen: value, rework: note, busy: b } = live.current;
    if (!w || b) return;
    setBusy(true);
    try {
      if (kind === "grade") {
        await api.post(`/homework-submissions/${w.id}/grade`, { score: value, feedback: "" });
      } else {
        await api.post(`/homework-submissions/${w.id}/return`, { feedback: t(note) });
      }
      setStats((s) => ({ ...s, [kind === "grade" ? "graded" : "returned"]: s[kind === "grade" ? "graded" : "returned"] + 1 }));
      Animated.timing(x, { toValue: kind === "grade" ? 500 : -500, duration: 220, useNativeDriver: true }).start(next);
    } catch (e) {
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => x.setValue(g.dx),
        onPanResponderRelease: (_, g) => {
          if (g.dx > SWIPE) act("grade");
          else if (g.dx < -SWIPE) act("return");
          else Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const finished = index >= items.length;
  const enter = useEnter(index);
  const rotate = x.interpolate({ inputRange: [-300, 0, 300], outputRange: ["-8deg", "0deg", "8deg"] });
  const okOpacity = x.interpolate({ inputRange: [0, SWIPE], outputRange: [0, 1], extrapolate: "clamp" });
  const backOpacity = x.interpolate({ inputRange: [-SWIPE, 0], outputRange: [1, 0], extrapolate: "clamp" });

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StackHeader
        title={t("t_swipeGrade")}
        sub={items.length ? t("t_nOfTotal", { n: Math.min(index + 1, items.length), total: items.length }) : " "}
        icon="close"
        onBack={() => {
          if (stats.graded || stats.returned) refresh();
          navigation.goBack();
        }}
      />
      {items.length ? (
        <View style={styles.progress}>
          <ProgressBar value={index / items.length} color={colors.teal} height={5} />
        </View>
      ) : null}

      {finished ? (
        <View style={styles.done}>
          <PopIn>
            <EmptyState
            icon="checkmark-done-outline"
            title={items.length ? t("t_allChecked") : t("t_queueEmpty")}
              body={items.length ? t("t_checkedStats", { graded: stats.graded, returned: stats.returned }) : t("t_queueEmptyBody")}
            />
          </PopIn>
          <PrimaryButton
            tone="teal"
            title={t("t_done")}
            onPress={() => {
              refresh();
              navigation.goBack();
            }}
          />
          {items.length ? <Confetti trigger={1} /> : null}
        </View>
      ) : (
        <>
          <Animated.View style={[styles.stage, enter]}>
            <Animated.View {...pan.panHandlers} style={[styles.card, { transform: [{ translateX: x }, { rotate }] }]}>
              <Animated.View style={[styles.stamp, styles.stampOk, { opacity: okOpacity }]}>
                <Text style={styles.stampText}>{t("t_accept")}</Text>
              </Animated.View>
              <Animated.View style={[styles.stamp, styles.stampBack, { opacity: backOpacity }]}>
                <Text style={styles.stampText}>{t("t_return")}</Text>
              </Animated.View>
              <View style={styles.who}>
                <Avatar name={work.student_name} size={44} />
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {work.student_name}
                  </Text>
                  <Text style={[styles.sub, work.status === "late" && { color: colors.red }]} numberOfLines={1}>
                    {[work.status === "late" ? t("t_late") : null, submittedLabel(work.submitted_at, language, t)].filter(Boolean).join(" · ")}
                  </Text>
                </View>
              </View>
              <Text style={styles.hw} numberOfLines={1}>
                {[work.homework_title, work.groupName].filter(Boolean).join(" · ")}
              </Text>
              <ScrollView style={styles.answerBox} contentContainerStyle={{ gap: space[2] }}>
                {work.text ? <Text style={styles.answer}>{work.text}</Text> : null}
                {work.link ? (
                  <Pressable onPress={() => openWebLink(work.link)} style={styles.file} accessibilityRole="link">
                    <Ionicons name="link-outline" size={18} color={colors.blue} />
                    <Text style={[styles.fileText, styles.flex]} numberOfLines={1}>
                      {work.link}
                    </Text>
                  </Pressable>
                ) : null}
                {(work.files || []).map((f) => (
                  <Pressable key={f.id} onPress={() => openWebLink(f.download_url)} style={styles.file} accessibilityRole="link">
                    <Ionicons name="document-attach-outline" size={18} color={colors.blue} />
                    <Text style={[styles.fileText, styles.flex]} numberOfLines={1}>
                      {f.original_name}
                    </Text>
                  </Pressable>
                ))}
                {!work.text && !work.link && !work.files?.length ? <Text style={styles.sub}>{t("t_emptyAnswer")}</Text> : null}
              </ScrollView>
              <Pressable onPress={() => navigation.navigate("Grade", { id: work.id })} accessibilityRole="button">
                <Text style={styles.more}>{t("t_openFull")}</Text>
              </Pressable>
            </Animated.View>
          </Animated.View>

          <View style={styles.controls}>
            {options.length ? (
              <View style={styles.row}>
                <Text style={styles.label}>{t("t_score")}</Text>
                {options.map((v) => (
                  <PressableScale
                    key={v}
                    scaleTo={0.9}
                    onPress={() => setScore(v)}
                    style={[styles.chip, chosen === v && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: chosen === v }}
                  >
                    <Text style={[styles.chipText, chosen === v && styles.chipTextOn]}>{`${v}/${work.max_score}`}</Text>
                  </PressableScale>
                ))}
              </View>
            ) : null}
            <View style={styles.row}>
              <Text style={styles.label}>{t("t_ifReturn")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2] }}>
                {REWORK_KEYS.map((key) => (
                  <Pressable
                    key={key}
                    onPress={() => setRework(key)}
                    style={[styles.chip, rework === key && styles.chipBackOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: rework === key }}
                  >
                    <Text style={[styles.chipText, rework === key && styles.chipTextOn]}>{t(key)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
            <View style={styles.buttons}>
              <PressableScale onPress={() => act("return")} disabled={busy} style={[styles.btn, styles.btnBack]} accessibilityRole="button">
                <Ionicons name="arrow-undo" size={18} color={colors.red} />
                <Text style={[styles.btnText, { color: colors.red }]}>{t("t_return")}</Text>
              </PressableScale>
              <PressableScale onPress={() => act("grade")} disabled={busy} style={[styles.btn, styles.btnOk]} accessibilityRole="button">
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                <Text style={[styles.btnText, { color: "#FFFFFF" }]}>
                  {chosen != null && work.max_score ? `${t("t_accept")} · ${chosen}` : t("t_accept")}
                </Text>
              </PressableScale>
            </View>
            <Text style={styles.hint}>{t("t_swipeHint")}</Text>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  progress: { paddingHorizontal: space[5] },
  // The card deck keeps a hand-sized width on tablets.
  stage: { flex: 1, width: "100%", maxWidth: MAX_FORM, alignSelf: "center", padding: space[5] },
  card: {
    flex: 1,
    gap: space[3],
    padding: space[5],
    borderRadius: radius.xl,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: "#0B1A3F",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  stamp: { position: "absolute", top: space[4], borderRadius: radius.m, paddingHorizontal: 12, paddingVertical: 6, zIndex: 2 },
  stampOk: { right: space[4], backgroundColor: c.teal },
  stampBack: { left: space[4], backgroundColor: c.red },
  stampText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  who: { flexDirection: "row", alignItems: "center", gap: space[3] },
  name: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  hw: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.blue },
  answerBox: { flex: 1, borderRadius: radius.l, backgroundColor: c.softGray, padding: space[3] },
  answer: { ...type.body, color: c.textPrimary },
  file: { flexDirection: "row", alignItems: "center", gap: space[2], padding: space[2], borderRadius: radius.m, backgroundColor: c.surface },
  fileText: { ...type.bodySmall, color: c.blue },
  more: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.teal, textAlign: "center" },
  controls: { paddingHorizontal: space[5], paddingBottom: space[3], gap: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  label: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.textSecondary, minWidth: 70 },
  chip: { paddingHorizontal: space[3], paddingVertical: 7, borderRadius: radius.m, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.teal, borderColor: c.teal },
  chipBackOn: { backgroundColor: c.navy, borderColor: c.navy },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: "#FFFFFF" },
  buttons: { flexDirection: "row", gap: space[2] },
  btn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 14, borderRadius: radius.l },
  btnBack: { backgroundColor: c.softRed },
  btnOk: { backgroundColor: c.teal },
  btnText: { ...type.button, fontSize: 15 },
  hint: { ...type.caption, color: c.textMuted, textAlign: "center" },
  done: { flex: 1, padding: space[5], justifyContent: "center", gap: space[4] },
});
