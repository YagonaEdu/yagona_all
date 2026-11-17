// «Успеваемость учеников»: one screen with every student of a group and three
// numbers each — exams (average best score), homework (average grade) and
// attendance — coloured by one rule (green 80%+, yellow 60–79%, red below).
// Below: the group's exams, each opening its results. A «?» explains it all.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, Card, Chips, EmptyState, Pill, ProgressBar, Segmented, Skeleton } from "../../components/ui";
import { FadeIn, PressableScale } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { attendancePct, CAME, getAll, scorePct } from "../data";
import { HelpButton, HelpSheet, LEVEL_TONE, levelOf, MAX_CONTENT, scoreTone, toneColor, useHelp, useLayout } from "../help";
import { useTeacher } from "../TeacherProvider";

// Results of more exams than this are not fetched (one request per exam).
const MAX_EXAMS = 15;
const LEVEL_RANK = { weak: 0, ok: 1, good: 2, none: 3 };

// Published exams of a group, newest first, with every student's result.
async function loadGroupExams(groupId) {
  const exams = (await getAll(`/vocab-exams?group=${encodeURIComponent(groupId)}`))
    .filter((e) => e.is_published)
    .sort((a, b) => new Date(b.opens_at || b.created_at || 0) - new Date(a.opens_at || a.created_at || 0))
    .slice(0, MAX_EXAMS);
  const results = await Promise.all(
    exams.map((e) =>
      api
        .get(`/vocab-exams/${e.id}/results`)
        .then((rows) => (Array.isArray(rows) ? rows : []))
        .catch(() => []),
    ),
  );
  return exams.map((exam, i) => ({ exam, rows: results[i] }));
}

function avg(values) {
  const known = values.filter((v) => v != null);
  return known.length ? Math.round(known.reduce((s, v) => s + v, 0) / known.length) : null;
}

export default function StudentsProgressScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const layout = useLayout();
  const help = useHelp("progress");
  const { view, refreshing, refresh } = useTeacher();
  const [group, setGroup] = useState(route.params?.group || view?.groups[0]?.id || null);
  const [sort, setSort] = useState("weak");
  const [exams, setExams] = useState({}); // groupId → [{ exam, rows }] | "error"
  const cache = useRef(exams);
  cache.current = exams;
  const info = view?.groupsById[group];

  const fetchExams = useCallback(async (groupId, force = false) => {
    if (!groupId || (!force && cache.current[groupId])) return;
    try {
      const list = await loadGroupExams(groupId);
      setExams((prev) => ({ ...prev, [groupId]: list }));
    } catch {
      setExams((prev) => ({ ...prev, [groupId]: "error" }));
    }
  }, []);

  // Opened before the groups were loaded: pick the first one when they arrive.
  useEffect(() => {
    if (!group && view?.groups[0]) setGroup(view.groups[0].id);
  }, [group, view]);

  useEffect(() => {
    fetchExams(group);
  }, [group, fetchExams]);

  const groupExams = Array.isArray(exams[group]) ? exams[group] : null;
  const examsFailed = exams[group] === "error";

  const data = useMemo(() => {
    if (!view || !group) return null;
    const students = view.roster(group);
    const hwIds = new Set(view.homeworks.filter((h) => h.group === group).map((h) => h.id));
    const graded = view.graded.filter((s) => hwIds.has(s.homework));

    const rows = students.map((student) => {
      // Exams: average of the best scores of the exams the student finished.
      const results = (groupExams || []).map(({ rows: r }) => r.find((x) => x.student === student.id)).filter(Boolean);
      const done = results.filter((r) => r.status === "done" && r.best_score != null);
      const exam = groupExams ? avg(done.map((r) => r.best_score)) : null;
      // Homework: average grade of checked work.
      const works = graded.filter((s) => s.student === student.id);
      const homework = scorePct(works);
      // Attendance in this group (marks carry the group; older rows may not).
      const marks = view.marksOf(student.id).filter((m) => !m.group || m.group === group);
      const attendance = attendancePct(marks);
      const { level, avg: overall } = levelOf([exam, homework, attendance]);
      return {
        student,
        exam,
        examsDone: done.length,
        homework,
        works: works.length,
        attendance,
        came: marks.filter((m) => CAME.includes(m.status)).length,
        lessons: marks.length,
        level,
        overall,
      };
    });

    const sorted = [...rows].sort((a, b) => {
      if (sort === "name") return a.student.full_name.localeCompare(b.student.full_name);
      // Students without any data always go last.
      if (a.overall == null || b.overall == null) return (a.overall == null) - (b.overall == null);
      const dir = sort === "weak" ? 1 : -1;
      return dir * (a.overall - b.overall) || LEVEL_RANK[a.level] - LEVEL_RANK[b.level];
    });

    return {
      rows: sorted,
      examAvg: avg(rows.map((r) => r.exam)),
      homeworkAvg: avg(rows.map((r) => r.homework)),
      attendanceAvg: avg(rows.map((r) => r.attendance)),
      needHelp: rows.filter((r) => r.level === "weak").length,
    };
  }, [view, group, groupExams, sort]);

  const onRefresh = async () => {
    await Promise.all([refresh(), fetchExams(group, true)]);
  };

  const groupOptions = (view?.groups || []).map((g) => ({ value: g.id, label: g.name }));
  const sortOptions = [
    { value: "weak", label: t("tp_sortWeak") },
    { value: "strong", label: t("tp_sortStrong") },
    { value: "name", label: t("tp_sortName") },
  ];
  const helpSteps = [
    { icon: "analytics-outline", tone: "blue", title: t("tp_progHelp1Title"), body: t("tp_progHelp1") },
    { icon: "color-palette-outline", tone: "amber", title: t("tp_progHelp2Title"), body: t("tp_progHelp2") },
    { icon: "hand-left-outline", tone: "teal", title: t("tp_progHelp3Title"), body: t("tp_progHelp3") },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.headerWrap}>
        <StackHeader
          title={t("tp_progressTitle")}
          sub={[info?.name, view?.courseName(info?.course)].filter(Boolean).join(" · ") || " "}
          onBack={() => navigation.goBack()}
          right={<HelpButton onPress={help.open} />}
        />
      </View>
      <ScrollView
        contentContainerStyle={[layout.column, styles.content]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        {groupOptions.length > 1 ? <Chips options={groupOptions} value={group} onChange={setGroup} /> : null}

        {!data ? (
          <EmptyState icon="people-outline" title={t("t_noGroups")} />
        ) : (
          <>
            {/* Group averages: three big numbers with icons and the colour legend. */}
            <Card style={styles.summary}>
              <View style={styles.summaryHead}>
                <Text style={styles.cardTitle}>{t("tp_groupAvg")}</Text>
                {data.needHelp ? <Pill label={t("tp_needHelpN", { count: data.needHelp })} tone="red" /> : null}
              </View>
              <View style={styles.bigRow}>
                <BigMetric icon="school-outline" label={t("tp_exams")} value={data.examAvg} loading={!groupExams && !examsFailed} />
                <BigMetric icon="document-text-outline" label={t("tp_homework")} value={data.homeworkAvg} />
                <BigMetric icon="calendar-outline" label={t("tp_attendance")} value={data.attendanceAvg} />
              </View>
              <View style={styles.legend} accessibilityLabel={t("tp_legend")}>
                {[
                  ["teal", "80%+"],
                  ["amber", "60–79%"],
                  ["red", "<60%"],
                ].map(([tone, label]) => (
                  <View key={tone} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: toneColor(colors, tone) }]} />
                    <Text style={styles.sub}>{label}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <Segmented options={sortOptions} value={sort} onChange={setSort} />

            {!data.rows.length ? <EmptyState icon="people-outline" title={t("t_noStudents")} /> : null}
            <View style={[styles.grid, layout.wide && styles.gridWide]}>
              {data.rows.map((row, i) => (
                <FadeIn key={row.student.id} delay={Math.min(i, 8) * 40} style={layout.wide ? styles.cellWide : null}>
                  <StudentCard
                    row={row}
                    examsTotal={groupExams ? groupExams.length : null}
                    onPress={() => navigation.navigate("StudentCard", { id: row.student.id, group })}
                  />
                </FadeIn>
              ))}
            </View>

            {/* The group's exams, each opens its results. */}
            <Caption title={t("tp_examsOfGroup")} action={t("t_exams")} onAction={() => navigation.navigate("Exams")} />
            {examsFailed ? <Text style={styles.sub}>{t("tp_examsLoadError")}</Text> : null}
            {!groupExams && !examsFailed ? <Skeleton height={72} /> : null}
            {groupExams && !groupExams.length ? <EmptyState icon="school-outline" title={t("tp_noExams")} /> : null}
            {groupExams?.length ? (
              <Card style={styles.list}>
                {groupExams.map(({ exam, rows }, i) => {
                  const done = rows.filter((r) => r.status === "done" && r.best_score != null);
                  const score = avg(done.map((r) => r.best_score));
                  const tint = toneColor(colors, scoreTone(score));
                  return (
                    <Pressable
                      key={exam.id}
                      onPress={() => navigation.navigate("ExamResults", { id: exam.id })}
                      style={({ pressed }) => [styles.examRow, i < groupExams.length - 1 && styles.rowLine, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel={exam.title}
                    >
                      <View style={[styles.examScore, { borderColor: tint }]}>
                        <Text style={[styles.examScoreText, { color: tint }]}>{score == null ? "—" : `${score}%`}</Text>
                      </View>
                      <View style={styles.flex}>
                        <Text style={styles.rowTitle} numberOfLines={1}>
                          {exam.title}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {t("tp_examPassed", { n: done.filter((r) => r.passed).length, total: rows.length })}
                          {exam.pass_score != null ? ` · ${t("t_exPassAt", { pct: exam.pass_score })}` : ""}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                    </Pressable>
                  );
                })}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>

      <HelpSheet visible={help.visible} onClose={help.close} title={t("tp_progHelpTitle")} steps={helpSteps} />
    </SafeAreaView>
  );
}

function BigMetric({ icon, label, value, loading }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const color = value == null ? colors.textMuted : toneColor(colors, scoreTone(value));
  return (
    <View style={styles.big}>
      <Ionicons name={icon} size={20} color={colors.textSecondary} />
      <Text style={[styles.bigValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>
        {loading ? "…" : value == null ? "—" : `${value}%`}
      </Text>
      <Text style={styles.sub} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

// One student: name and a plain-words level, then three labelled bars.
function StudentCard({ row, examsTotal, onPress }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <PressableScale
      scaleTo={0.98}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${row.student.full_name}: ${t(`tp_level_${row.level}`)}`}
    >
      <Card style={[styles.studentCard, row.level === "weak" && styles.studentWeak]}>
        <View style={styles.studentHead}>
          <Avatar name={row.student.full_name} size={40} />
          <View style={styles.flex}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {row.student.full_name}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {row.overall == null ? t("tp_level_none") : `${row.overall}%`}
            </Text>
          </View>
          <Pill label={t(`tp_level_${row.level}`)} tone={LEVEL_TONE[row.level]} />
        </View>
        <MetricLine
          icon="school-outline"
          label={t("tp_exams")}
          value={row.exam}
          detail={examsTotal == null ? "…" : t("tp_examsN", { n: row.examsDone, total: examsTotal })}
        />
        <MetricLine icon="document-text-outline" label={t("tp_homework")} value={row.homework} detail={t("tp_hwN", { count: row.works })} />
        <MetricLine
          icon="calendar-outline"
          label={t("tp_attendance")}
          value={row.attendance}
          detail={t("tp_attN", { n: row.came, total: row.lessons })}
        />
      </Card>
    </PressableScale>
  );
}

function MetricLine({ icon, label, value, detail }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const color = value == null ? colors.textMuted : toneColor(colors, scoreTone(value));
  return (
    <View style={styles.metric}>
      <View style={styles.metricTop}>
        <Ionicons name={icon} size={15} color={colors.textSecondary} />
        <Text style={[styles.metricLabel, styles.flex]} numberOfLines={1}>
          {label}
          <Text style={styles.metricDetail}>{`  ${detail}`}</Text>
        </Text>
        <Text style={[styles.metricValue, { color }]}>{value == null ? t("tp_noData") : `${value}%`}</Text>
      </View>
      <ProgressBar value={(value ?? 0) / 100} color={color} height={6} />
    </View>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  headerWrap: { width: "100%", maxWidth: MAX_CONTENT, alignSelf: "center" },
  content: { paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  cardTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  pressed: { opacity: 0.7 },

  summary: { gap: space[3] },
  summaryHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2], flexWrap: "wrap" },
  bigRow: { flexDirection: "row", gap: space[2] },
  big: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    paddingVertical: space[3],
    paddingHorizontal: space[1],
    borderRadius: radius.l,
    backgroundColor: c.background,
  },
  bigValue: { ...type.h2 },
  legend: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: space[4] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },

  grid: { gap: space[3] },
  gridWide: { flexDirection: "row", flexWrap: "wrap" },
  cellWide: { width: "48.8%" },
  studentCard: { gap: space[3] },
  studentWeak: { borderColor: c.red, borderWidth: 1.5 },
  studentHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  metric: { gap: 6 },
  metricTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  metricLabel: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  metricDetail: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  metricValue: { ...type.bodySmall, fontFamily: "Inter_700Bold" },

  list: { padding: 0, overflow: "hidden" },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  examRow: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  examScore: { width: 56, height: 56, borderRadius: 28, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  examScoreText: { fontSize: 15, fontFamily: "Inter_700Bold" },
});
