// 7.1 «Аналитика» (Figma): attendance, average score and homework hand-in
// for a period, a weekly attendance chart and each group's numbers.
// Everything is counted from the server's attendance marks and graded work.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useScrollToTop } from "@react-navigation/native";
import { Card, ProgressBar, Skeleton } from "../../components/ui";
import { CountText, GrowBar, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { formatMonthYear } from "../../home/formatters";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, TeacherHeader } from "../components";
import { addDays, attendancePct, dayStart, getAll } from "../data";
import { MAX_CONTENT, ProgressLink } from "../help";
import { useTeacher } from "../TeacherProvider";

const PERIODS = { week: 7, month: 30, all: null };
const WEEKS = 8;

export default function TeacherAnalyticsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view } = useTeacher();
  const [period, setPeriod] = useState("month");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef(null);
  useScrollToTop(scrollRef);

  const load = useCallback(async () => {
    try {
      const [marks, graded] = await Promise.all([getAll("/attendance"), getAll("/homework-submissions?status=graded")]);
      setData({ marks, graded });
      setError(null);
    } catch (e) {
      setError(e?.message || "network");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const stats = useMemo(() => {
    if (!data) return null;
    const now = new Date();
    const days = PERIODS[period];
    const from = days ? addDays(dayStart(now), -days + 1) : null;
    const inPeriod = (date) => !from || (date && new Date(date) >= from);
    const marks = data.marks.filter((m) => inPeriod(m.lesson_starts_at));
    const graded = data.graded.filter((s) => inPeriod(s.graded_at) && s.score != null && s.max_score);
    const avgScore = graded.length
      ? Math.round((graded.reduce((sum, s) => sum + Math.min(1, s.score / s.max_score), 0) / graded.length) * 100)
      : null;

    const homeworks = (view?.homeworks || []).filter((h) => inPeriod(h.created_at));
    const total = homeworks.reduce((sum, h) => sum + (h.total_students || 0), 0);
    const handed = homeworks.reduce((sum, h) => sum + (h.submitted_count || 0) + (h.graded_count || 0), 0);

    // Attendance per week for the last WEEKS weeks (Monday-based).
    const monday = dayStart(now);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const start = addDays(monday, -7 * (WEEKS - 1 - i));
      const end = addDays(start, 7);
      const rows = data.marks.filter((m) => {
        const d = new Date(m.lesson_starts_at);
        return d >= start && d < end;
      });
      return { start, pct: attendancePct(rows) };
    });

    const groups = (view?.groups || []).map((g) => ({
      group: g,
      pct: attendancePct(marks.filter((m) => m.group === g.id)),
    }));

    return {
      attendance: attendancePct(marks),
      avgScore,
      handIn: total ? Math.round((handed / total) * 100) : null,
      students: view?.dashboard?.students_count ?? null,
      weeks,
      groups,
    };
  }, [data, period, view]);

  if (error && !data) return <ErrorBox onRetry={load} />;

  const month = formatMonthYear(new Date(), language);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.safe}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor="#FFFFFF" colors={[colors.blue]}
        />
      }
    >
      <TeacherHeader
        kicker={month.charAt(0).toUpperCase() + month.slice(1)}
        title={t("t_analytics")}
        avatarName={view?.me?.name}
        avatarUri={view?.me?.photo_url}
        avatarKey={view?.me?.avatar}
        onAvatar={() => navigation.navigate("TeacherProfile")}
      >
        <View style={styles.periods}>
          {Object.keys(PERIODS).map((key) => (
            <Pressable
              key={key}
              onPress={() => setPeriod(key)}
              style={[styles.period, period === key && styles.periodOn]}
              accessibilityRole="tab"
              accessibilityState={{ selected: period === key }}
            >
              <Text style={[styles.periodText, period === key && styles.periodTextOn]}>{t(`t_period_${key}`)}</Text>
            </Pressable>
          ))}
        </View>
      </TeacherHeader>

      <View style={styles.body}>
        {!stats ? (
          <Skeleton height={200} />
        ) : (
          <Stagger gap={space[3]}>
            <View style={styles.grid}>
              <Tile value={stats.attendance} suffix="%" label={t("t_attendanceLower")} color={colors.teal} onPress={() => navigation.navigate("AttendanceStats")} />
              <Tile value={stats.avgScore} suffix="%" label={t("t_avgScore")} color={colors.textPrimary} onPress={() => navigation.navigate("GroupPerformance")} />
              <Tile value={stats.handIn} suffix="%" label={t("t_handInRate")} color={colors.blue} />
              <Tile value={stats.students} label={t("t_studentsLabel")} color={colors.violet} />
            </View>

            <ProgressLink onPress={() => navigation.navigate("StudentsProgress")} />

            <Card style={styles.chart}>
              <Text style={styles.chartTitle}>{t("t_attendanceByWeek")}</Text>
              <View style={styles.bars}>
                {stats.weeks.map((w, i) => (
                  <View key={i} style={styles.barCol}>
                    <Text style={styles.barValue}>{w.pct == null ? "" : w.pct}</Text>
                    <View style={styles.barTrack}>
                      <GrowBar
                        pct={w.pct ?? 0}
                        delay={200 + i * 60}
                        color={i === stats.weeks.length - 1 ? colors.teal : colors.softTeal}
                        style={styles.bar}
                      />
                    </View>
                    <Text style={styles.barLabel}>{w.start.getDate()}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <Caption title={t("t_byGroups")} />
            <Card style={styles.list}>
              {stats.groups.map((row, i) => (
                <Pressable
                  key={row.group.id}
                  onPress={() => navigation.navigate("TeacherGroup", { id: row.group.id })}
                  style={[styles.row, i < stats.groups.length - 1 && styles.rowLine]}
                >
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {row.group.name}
                    </Text>
                    <View style={styles.rowBar}>
                      <ProgressBar value={(row.pct ?? 0) / 100} color={row.pct != null && row.pct < 60 ? colors.red : colors.teal} height={5} />
                    </View>
                  </View>
                  <Text style={styles.rowPct}>{row.pct == null ? "—" : `${row.pct}%`}</Text>
                </Pressable>
              ))}
            </Card>
          </Stagger>
        )}
      </View>
    </ScrollView>
  );
}

function Tile({ value, suffix = "", label, color, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Card style={styles.tile} onPress={onPress} accessibilityLabel={label}>
      <CountText value={value} suffix={suffix} style={[styles.tileValue, { color }]} />
      <View style={styles.tileFoot}>
        <Text style={[styles.tileLabel, styles.flex]}>{label}</Text>
        {onPress ? <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} /> : null}
      </View>
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  scroll: { paddingBottom: space[12] },
  body: { width: "100%", maxWidth: MAX_CONTENT, alignSelf: "center", paddingHorizontal: space[5], paddingTop: space[4], gap: space[3] },
  periods: { flexDirection: "row", backgroundColor: "rgba(255,255,255,0.12)", borderRadius: radius.m, padding: 4, marginTop: space[1] },
  period: { flex: 1, alignItems: "center", paddingVertical: space[2], borderRadius: 10 },
  periodOn: { backgroundColor: "#FFFFFF" },
  periodText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.8)" },
  periodTextOn: { color: c.navy },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  tile: { width: "48.5%", flexGrow: 1, gap: 2 },
  tileValue: { ...type.h1 },
  tileFoot: { flexDirection: "row", alignItems: "center", gap: 4 },
  tileLabel: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  chart: { gap: space[3] },
  chartTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: space[2], height: 140 },
  barCol: { flex: 1, alignItems: "center", gap: 4, height: "100%" },
  barValue: { fontSize: 10, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  barTrack: { flex: 1, width: "100%", justifyContent: "flex-end", borderRadius: 6, backgroundColor: c.track, overflow: "hidden" },
  bar: { width: "100%", borderRadius: 6 },
  barLabel: { fontSize: 11, fontFamily: "Inter_500Medium", color: c.textSecondary },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowBar: { marginTop: 6 },
  rowPct: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary, minWidth: 48, textAlign: "right" },
});
