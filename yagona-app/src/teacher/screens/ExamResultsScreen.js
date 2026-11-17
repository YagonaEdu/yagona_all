// 5.5 «Результаты экзамена» (Figma) for a word exam: average score, who passed,
// how scores spread against the pass mark, the words most students got wrong
// (read from each student's best attempt), and every student's result.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Alert, Platform, Pressable, RefreshControl, ScrollView, Share, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, Card, EmptyState, IconButton, Pill, ProgressBar, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { CountText, FadeIn, GrowBar, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, StackHeader } from "../components";
import { confirmAction } from "../confirm";
import { HelpButton, HelpSheet, MAX_CONTENT, useHelp } from "../help";
import { examPill, examWhen } from "./ExamsScreen";

const BUCKETS = [
  { from: 0, to: 49, label: "<50" },
  { from: 50, to: 69, label: "50–69" },
  { from: 70, to: 89, label: "70–89" },
  { from: 90, to: 100, label: "90+" },
];
const MAX_REVIEWS = 40;

// Words answered wrong most often across the given attempts' reviews.
export function hardestWords(attempts, limit = 5) {
  const byWord = {};
  attempts.forEach((a) =>
    (a.review || []).forEach((q) => {
      const key = q.word || q.prompt;
      const row = (byWord[key] = byWord[key] || { prompt: q.prompt, expected: q.expected, asked: 0, wrong: 0 });
      row.asked += 1;
      if (!q.is_correct) row.wrong += 1;
    }),
  );
  return Object.values(byWord)
    .filter((w) => w.wrong > 0)
    .sort((a, b) => b.wrong / b.asked - a.wrong / a.asked || b.wrong - a.wrong)
    .slice(0, limit)
    .map((w) => ({ ...w, pct: Math.round(((w.asked - w.wrong) / w.asked) * 100) }));
}

export default function ExamResultsScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const id = route.params?.id;
  const [exam, setExam] = useState(null);
  const [rows, setRows] = useState(null);
  const [hard, setHard] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const help = useHelp("examResults");
  const helpSteps = [
    { icon: "stats-chart-outline", tone: "blue", title: t("tp_exHelp1Title"), body: t("tp_exHelp1") },
    { icon: "bar-chart-outline", tone: "teal", title: t("tp_exHelp2Title"), body: t("tp_exHelp2") },
    { icon: "people-outline", tone: "amber", title: t("tp_exHelp3Title"), body: t("tp_exHelp3") },
  ];

  const load = useCallback(async () => {
    try {
      const [e, r] = await Promise.all([api.get(`/vocab-exams/${id}`), api.get(`/vocab-exams/${id}/results`)]);
      setExam(e);
      setRows(Array.isArray(r) ? r : []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [id]);

  // Read again on focus: the exam may have been edited.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // The hardest words come from the best attempt of each student who finished.
  useEffect(() => {
    if (!rows) return;
    let cancelled = false;
    const ids = rows.map((r) => r.best_attempt).filter(Boolean).slice(0, MAX_REVIEWS);
    Promise.all(ids.map((a) => api.get(`/vocab-attempts/${a}`).catch(() => null)))
      .then((list) => !cancelled && setHard(hardestWords(list.filter(Boolean))))
      .catch(() => !cancelled && setHard([]));
    return () => {
      cancelled = true;
    };
  }, [rows]);

  const stats = useMemo(() => {
    if (!rows || !exam) return null;
    const done = rows.filter((r) => r.status === "done" && r.best_score != null);
    const passed = done.filter((r) => r.passed).length;
    const counts = BUCKETS.map((b) => done.filter((r) => r.best_score >= b.from && r.best_score <= b.to).length);
    return {
      done: done.length,
      total: rows.length,
      avg: done.length ? Math.round(done.reduce((s, r) => s + r.best_score, 0) / done.length) : null,
      passedPct: done.length ? Math.round((passed / done.length) * 100) : null,
      failedN: done.length - passed,
      counts,
      peak: Math.max(1, ...counts),
    };
  }, [rows, exam]);

  const patch = async (body, message) => {
    setBusy(true);
    try {
      setExam(await api.patch(`/vocab-exams/${id}`, body));
      toast(message, "success");
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const publish = () => patch({ is_published: true }, t("t_exPublished"));

  // The server counts attempts per exam, so one more attempt is for everyone.
  const extraAttempt = () => {
    const run = () => patch({ attempts_allowed: exam.attempts_allowed + 1 }, t("t_exAttemptAdded"));
    if (Platform.OS === "web") return run();
    Alert.alert(t("t_exExtraAttempt"), t("t_exExtraAttemptBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("t_exAdd"), onPress: run },
    ]);
  };

  const share = () => {
    if (!exam || !stats) return;
    const lines = [
      `${exam.title} · ${exam.group_name}`,
      `${t("t_exDoneOf", { n: stats.done, total: stats.total })}`,
      stats.avg != null ? `${t("t_avgScore")}: ${stats.avg}%` : null,
      stats.passedPct != null ? `${t("t_exPassedLower")}: ${stats.passedPct}% (${t("t_exPassAt", { pct: exam.pass_score })})` : null,
      hard?.length ? `${t("t_exHardest")}: ${hard.map((w) => w.prompt).join(", ")}` : null,
    ];
    Share.share({ message: lines.filter(Boolean).join("\n") }).catch(() => {});
  };

  // The server refuses to delete an exam that students have already taken.
  const remove = async () => {
    const ok = await confirmAction({ title: t("t_exDelete"), message: exam.title, ok: t("t_delete"), cancel: t("cancel") });
    if (!ok) return;
    try {
      await api.delete(`/vocab-exams/${id}`);
      toast(t("t_deleted"), "success");
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const pill = exam ? examPill(exam, t) : null;
  const behind = (rows || []).filter((r) => r.status === "done" && r.passed === false).length;
  const canExtra = exam && exam.attempts_allowed != null && exam.state !== "closed" && behind > 0;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={exam?.title || t("t_exResults")}
        sub={exam ? [exam.group_name, t("t_exDoneOf", { n: stats?.done ?? 0, total: stats?.total ?? 0 })].join(" · ") : " "}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.headerActions}>
            <HelpButton onPress={help.open} />
            <IconButton icon="share-outline" label={t("t_share")} onPress={share} />
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        {failed && !exam ? <ErrorBox onRetry={load} /> : null}
        {!exam && !failed ? <Skeleton height={200} /> : null}
        {exam ? (
          <Stagger gap={space[3]}>
            <FadeIn style={styles.meta}>
              <Pill label={pill.label} tone={pill.tone} dot={exam.state === "open" && exam.is_published} />
              <Text style={[styles.sub, styles.flex]} numberOfLines={2}>
                {[examWhen(exam, language, t), exam.list_title].filter(Boolean).join(" · ")}
              </Text>
            </FadeIn>

            {!exam.is_published ? (
              <Card style={styles.draft}>
                <Ionicons name="eye-off-outline" size={20} color={colors.amber} />
                <Text style={[styles.sub, styles.flex]}>{t("t_exDraftHint")}</Text>
              </Card>
            ) : null}
            {!exam.is_published ? <PrimaryButton tone="teal" icon="send" title={t("t_exPublish")} busy={busy} onPress={publish} /> : null}

            <View style={styles.tiles}>
              <Tile value={stats?.avg} suffix="%" label={t("t_avgScore")} color={colors.textPrimary} />
              <Tile value={stats?.passedPct} suffix="%" label={t("t_exPassedLower")} color={colors.teal} />
              <Tile value={stats ? stats.failedN : "…"} label={t("t_exFailedLower")} color={colors.red} />
            </View>

            <Card style={styles.chart}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{t("t_exSpread")}</Text>
                <Text style={styles.sub}>{t("t_exPassAt", { pct: exam.pass_score })}</Text>
              </View>
              {stats && !stats.done ? <Text style={styles.sub}>{t("t_exNoFinished")}</Text> : null}
              <View style={styles.bars}>
                {BUCKETS.map((b, i) => {
                  const n = stats?.counts[i] || 0;
                  const ok = b.from >= exam.pass_score;
                  const edge = !ok && b.to >= exam.pass_score;
                  return (
                    <View key={b.label} style={styles.barCol}>
                      <Text style={styles.barValue}>{n || ""}</Text>
                      <View style={styles.barTrack}>
                        <GrowBar
                          pct={(n / (stats?.peak || 1)) * 100}
                          delay={200 + i * 80}
                          color={ok ? colors.teal : edge ? colors.amber : colors.red}
                          style={styles.bar}
                        />
                      </View>
                      <Text style={styles.barLabel}>{b.label}</Text>
                    </View>
                  );
                })}
              </View>
            </Card>

            <Caption title={t("t_exHardest")} />
            {!hard ? <Skeleton height={80} /> : null}
            {hard && !hard.length ? <Text style={styles.sub}>{stats?.done ? t("t_exNoMistakes") : t("t_exNoFinished")}</Text> : null}
            {hard?.length ? (
              <Card style={styles.list}>
                {hard.map((w, i) => (
                  <View key={`${w.prompt}-${i}`} style={[styles.row, i < hard.length - 1 && styles.rowLine]}>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {w.prompt}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {`${t("t_exAnswer")}: ${w.expected}`}
                      </Text>
                      <View style={styles.rowBar}>
                        <ProgressBar value={w.pct / 100} color={w.pct < 50 ? colors.red : colors.amber} height={5} />
                      </View>
                    </View>
                    <Text style={[styles.rowPct, { color: w.pct < 50 ? colors.red : colors.amber }]}>{`${w.pct}%`}</Text>
                  </View>
                ))}
              </Card>
            ) : null}

            <Caption title={t("t_exStudents")} />
            {rows && !rows.length ? <EmptyState icon="people-outline" title={t("t_noStudents")} /> : null}
            {rows?.length ? (
              <Card style={styles.list}>
                {rows.map((r, i) => {
                  const tone = r.status !== "done" ? "gray" : r.passed ? "teal" : "red";
                  return (
                    <Pressable
                      key={r.student}
                      onPress={() => (r.best_attempt ? navigation.navigate("ExamAttempt", { id: r.best_attempt }) : navigation.navigate("StudentCard", { id: r.student }))}
                      style={[styles.row, i < rows.length - 1 && styles.rowLine]}
                      accessibilityRole="button"
                    >
                      <Avatar name={r.student_name} size={36} />
                      <View style={styles.flex}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {r.student_name}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {r.status === "done"
                            ? t("t_exAttemptsUsed", { n: r.attempts_used, total: exam.attempts_allowed ?? "∞" })
                            : t(`t_exSt_${r.status}`)}
                        </Text>
                      </View>
                      <Pill label={r.best_score != null ? `${r.best_score}%` : "—"} tone={tone} dot={false} />
                    </Pressable>
                  );
                })}
              </Card>
            ) : null}

            {canExtra ? (
              <PrimaryButton
                tone="teal"
                variant="outline"
                icon="refresh"
                title={t("t_exExtraAttemptN", { count: behind })}
                busy={busy}
                onPress={extraAttempt}
              />
            ) : null}

            <View style={styles.manage}>
              <Pressable onPress={() => navigation.navigate("NewExam", { exam })} style={styles.manageBtn} accessibilityRole="button">
                <Ionicons name="create-outline" size={18} color={colors.teal} />
                <Text style={[styles.manageText, { color: colors.teal }]}>{t("t_exEdit")}</Text>
              </Pressable>
              {!rows?.some((r) => r.status !== "not_started") ? (
                <Pressable onPress={remove} style={styles.manageBtn} accessibilityRole="button">
                  <Ionicons name="trash-outline" size={18} color={colors.red} />
                  <Text style={[styles.manageText, { color: colors.red }]}>{t("t_exDelete")}</Text>
                </Pressable>
              ) : null}
            </View>
          </Stagger>
        ) : null}
      </ScrollView>
      <HelpSheet visible={help.visible} onClose={help.close} title={t("tp_exHelpTitle")} steps={helpSteps} />
    </SafeAreaView>
  );
}

function Tile({ value, suffix, label, color }) {
  const styles = useStyles(makeStyles);
  return (
    <Card style={styles.tile}>
      <CountText value={value} suffix={suffix} style={[styles.tileValue, { color }]} />
      <Text style={styles.sub} numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: {
    width: "100%",
    maxWidth: MAX_CONTENT,
    alignSelf: "center",
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: space[12],
    gap: space[3],
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: space[2] },
  meta: { flexDirection: "row", alignItems: "center", gap: space[2] },
  draft: { flexDirection: "row", alignItems: "center", gap: space[3], backgroundColor: c.softAmber, borderColor: c.softAmber },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  chart: { gap: space[3] },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: space[3], height: 120 },
  barCol: { flex: 1, alignItems: "center", gap: 4, height: "100%" },
  barValue: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  barTrack: { flex: 1, width: "100%", justifyContent: "flex-end", borderRadius: radius.s, backgroundColor: c.track, overflow: "hidden" },
  bar: { width: "100%", borderRadius: radius.s },
  barLabel: { fontSize: 11, fontFamily: "Inter_500Medium", color: c.textSecondary },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowBar: { marginTop: 6 },
  manage: { flexDirection: "row", justifyContent: "center", gap: space[6], paddingVertical: space[2] },
  manageBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: space[2] },
  manageText: { ...type.bodySmall, fontFamily: "Inter_700Bold" },
  rowPct: { ...type.h3, fontFamily: "Inter_700Bold", minWidth: 48, textAlign: "right" },
});
