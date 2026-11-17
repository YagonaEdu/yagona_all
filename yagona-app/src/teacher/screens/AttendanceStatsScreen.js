// 7.2 «Посещаемость» (Figma): a month of attendance — three numbers, a
// calendar coloured by each day's share of students who came, and who misses most.
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Card, Chips, EmptyState, IconButton, Pill } from "../../components/ui";
import { CountText, FadeIn, Stagger } from "../../components/motion";
import { formatMonthYear, formatWeekdayNarrow } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { attendancePct } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export function dayColor(colors, pct) {
  if (pct == null) return { bg: "transparent", fg: colors.textSecondary };
  if (pct >= 90) return { bg: colors.teal, fg: "#FFFFFF" };
  if (pct >= 75) return { bg: colors.softTeal, fg: colors.teal };
  if (pct >= 60) return { bg: colors.softAmber, fg: colors.amber };
  return { bg: colors.softRed, fg: colors.red };
}

export default function AttendanceStatsScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const [group, setGroup] = useState(route.params?.group || "all");
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const stats = useMemo(() => {
    if (!view) return null;
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const marks = view.marks.filter((m) => {
      const d = new Date(m.lesson_starts_at);
      return d >= month && d < next && (group === "all" || m.group === group);
    });
    const byDay = {};
    const byStudent = {};
    marks.forEach((m) => {
      const day = new Date(m.lesson_starts_at).getDate();
      (byDay[day] = byDay[day] || []).push(m);
      if (m.status === "absent") byStudent[m.student] = (byStudent[m.student] || 0) + 1;
    });
    const missers = Object.entries(byStudent)
      .map(([id, n]) => ({ student: view.studentsById[id], n, pct: attendancePct(marks.filter((m) => m.student === id)) }))
      .filter((r) => r.student)
      .sort((a, b) => b.n - a.n)
      .slice(0, 5);
    return {
      pct: attendancePct(marks),
      absent: marks.filter((m) => m.status === "absent").length,
      late: marks.filter((m) => m.status === "late").length,
      dayPct: (day) => (byDay[day] ? attendancePct(byDay[day]) : null),
      missers,
      empty: !marks.length,
    };
  }, [view, month, group]);

  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (month.getDay() + 6) % 7;
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const title = formatMonthYear(month, language);
  const weekdays = Array.from({ length: 7 }, (_, i) => formatWeekdayNarrow(new Date(2024, 0, 1 + i), language));
  const today = new Date();
  const thisMonth = today.getFullYear() === month.getFullYear() && today.getMonth() === month.getMonth();

  const groupOptions = [{ value: "all", label: t("t_allGroups") }, ...(view?.groups || []).map((g) => ({ value: g.id, label: g.name }))];

  const onRefresh = refresh;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader title={t("t_attendanceStats")} sub={title} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        {groupOptions.length > 2 ? <Chips options={groupOptions} value={group} onChange={setGroup} /> : null}
        <Stagger gap={space[3]}>
          <View style={styles.tiles}>
            <Tile value={stats?.pct} suffix="%" label={t("t_attendanceLower")} color={colors.teal} />
            <Tile value={stats ? stats.absent : "…"} label={t("t_absences")} color={colors.red} />
            <Tile value={stats ? stats.late : "…"} label={t("t_lates")} color={colors.amber} />
          </View>

          <Card style={styles.calendar}>
            <View style={styles.calHead}>
              <IconButton icon="chevron-back" label={t("t_prevMonth")} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
              <Text style={styles.calTitle}>{title}</Text>
              <IconButton
                icon="chevron-forward"
                label={t("t_nextMonth")}
                onPress={() => !thisMonth && setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              />
            </View>
            <View style={styles.grid}>
              {weekdays.map((w, i) => (
                <Text key={`w${i}`} style={styles.weekday}>
                  {w}
                </Text>
              ))}
              {cells.map((day, i) => {
                const pct = day ? stats?.dayPct(day) : null;
                const tone = dayColor(colors, pct);
                const isToday = thisMonth && day === today.getDate();
                return (
                  <View key={`${month.getMonth()}-${group}-${i}`} style={styles.cellWrap}>
                    {day ? (
                      <FadeIn delay={day * 14} offset={6} style={styles.flex}>
                        <View style={[styles.cell, { backgroundColor: tone.bg }, isToday && styles.today]} accessibilityLabel={pct == null ? String(day) : `${day}: ${pct}%`}>
                          <Text style={[styles.cellText, { color: tone.fg }]}>{day}</Text>
                        </View>
                      </FadeIn>
                    ) : null}
                  </View>
                );
              })}
            </View>
            <View style={styles.legend}>
              {[
                [95, "90%+"],
                [80, "75–89%"],
                [65, "60–74%"],
                [10, "<60%"],
              ].map(([p, label]) => (
                <View key={label} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: dayColor(colors, p).bg }]} />
                  <Text style={styles.sub}>{label}</Text>
                </View>
              ))}
            </View>
          </Card>

          <Caption title={t("t_missMost")} />
          {stats && !stats.missers.length ? <EmptyState icon="happy-outline" title={t("t_noMisses")} /> : null}
          {stats?.missers.length ? (
            <Card style={styles.list}>
              {stats.missers.map((r, i) => (
                <Pressable
                  key={r.student.id}
                  onPress={() => navigation.navigate("StudentCard", { id: r.student.id })}
                  style={[styles.row, i < stats.missers.length - 1 && styles.rowLine]}
                  accessibilityRole="button"
                >
                  <Avatar name={r.student.full_name} size={36} />
                  <View style={styles.flex}>
                    <Text style={styles.name} numberOfLines={1}>
                      {r.student.full_name}
                    </Text>
                    <Text style={styles.sub}>{t("t_missedTimes", { count: r.n })}</Text>
                  </View>
                  <Pill label={r.pct == null ? "—" : `${r.pct}%`} tone={r.pct != null && r.pct < 60 ? "red" : "amber"} dot={false} />
                </Pressable>
              ))}
            </Card>
          ) : null}
        </Stagger>
      </ScrollView>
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
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  calendar: { gap: space[2] },
  calHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  calTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  weekday: { width: `${100 / 7}%`, textAlign: "center", fontSize: 11, fontFamily: "Inter_600SemiBold", color: c.textSecondary, paddingVertical: 4 },
  cellWrap: { width: `${100 / 7}%`, aspectRatio: 1, padding: 3 },
  cell: { flex: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  today: { borderWidth: 2, borderColor: c.navy },
  cellText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space[3], marginTop: space[1] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  name: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
});
