// 7.3 «Успеваемость группы» (Figma): the group's average score, how it moved
// week by week, and the score of every homework. The server has no topics, so
// homework takes the place of the topic list.
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, Chips, EmptyState, ProgressBar } from "../../components/ui";
import { CountText, GrowBar, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { addDays, scorePct } from "../data";
import { MAX_CONTENT, ProgressLink } from "../help";
import { startOfWeekMonday } from "../../home/formatters";
import { useTeacher } from "../TeacherProvider";

const WEEKS = 8;

export default function GroupPerformanceScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const [group, setGroup] = useState(route.params?.group || view?.groups[0]?.id || null);
  const info = view?.groupsById[group];

  const stats = useMemo(() => {
    if (!view || !group) return null;
    const homeworks = view.homeworks.filter((h) => h.group === group && h.is_published);
    const ids = new Set(homeworks.map((h) => h.id));
    const graded = view.graded.filter((s) => ids.has(s.homework));
    const monday = startOfWeekMonday(new Date());
    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const start = addDays(monday, -7 * (WEEKS - 1 - i));
      const end = addDays(start, 7);
      return { start, pct: scorePct(graded.filter((s) => s.graded_at && new Date(s.graded_at) >= start && new Date(s.graded_at) < end)) };
    });
    const total = homeworks.reduce((sum, h) => sum + (h.total_students || 0), 0);
    const handed = homeworks.reduce((sum, h) => sum + (h.submitted_count || 0) + (h.graded_count || 0), 0);
    return {
      avg: scorePct(graded),
      count: graded.length,
      handIn: total ? Math.round((handed / total) * 100) : null,
      weeks,
      rows: homeworks.map((h) => ({ h, pct: scorePct(graded.filter((s) => s.homework === h.id)), n: graded.filter((s) => s.homework === h.id).length })),
    };
  }, [view, group]);

  const tone = (pct) => (pct == null ? colors.track : pct >= 80 ? colors.teal : pct >= 60 ? colors.amber : colors.red);
  const options = (view?.groups || []).map((g) => ({ value: g.id, label: g.name }));

  const onRefresh = refresh;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={t("t_performance")}
        sub={[info?.name, view?.courseName(info?.course)].filter(Boolean).join(" · ")}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        {options.length > 1 ? <Chips options={options} value={group} onChange={setGroup} /> : null}
        {stats ? (
          <Stagger key={group} gap={space[3]}>
            <View style={styles.tiles}>
              <Tile value={stats.avg} suffix="%" label={t("t_avgScore")} color={colors.textPrimary} />
              <Tile value={stats.count} label={t("t_gradedWorks")} color={colors.teal} />
              <Tile value={stats.handIn} suffix="%" label={t("t_handInRate")} color={colors.blue} />
            </View>

            <Card style={styles.chart}>
              <Text style={styles.chartTitle}>{t("t_scoreByWeek")}</Text>
              {stats.weeks.every((w) => w.pct == null) ? <Text style={styles.sub}>{t("t_noRecentScores")}</Text> : null}
              <View style={styles.bars}>
                {stats.weeks.map((w, i) => (
                  <View key={i} style={styles.barCol}>
                    <Text style={styles.barValue}>{w.pct == null ? "" : w.pct}</Text>
                    <View style={styles.barTrack}>
                      <GrowBar pct={w.pct ?? 0} delay={200 + i * 60} color={i === WEEKS - 1 ? colors.blue : colors.softBlue} style={styles.bar} />
                    </View>
                    <Text style={styles.barLabel}>{w.start.getDate()}</Text>
                  </View>
                ))}
              </View>
            </Card>

            <ProgressLink onPress={() => navigation.navigate("StudentsProgress", { group })} />

            <Caption title={t("t_byHomework")} action={t("t_heatmapShort")} onAction={() => navigation.navigate("TopicHeatmap", { group })} />
            {!stats.rows.length ? <EmptyState icon="document-text-outline" title={t("t_noHomework")} /> : null}
            {stats.rows.length ? (
              <Card style={styles.list}>
                {stats.rows.map(({ h, pct, n }, i) => (
                  <Pressable
                    key={h.id}
                    onPress={() => navigation.navigate("TeacherHomework", { id: h.id })}
                    style={[styles.row, i < stats.rows.length - 1 && styles.rowLine]}
                    accessibilityRole="button"
                  >
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {h.title}
                      </Text>
                      <Text style={styles.sub}>
                        {t("t_handedIn", { n: (h.submitted_count || 0) + (h.graded_count || 0), total: h.total_students || 0 })}
                        {n ? ` · ${t("t_gradedN", { n })}` : ""}
                      </Text>
                      <View style={styles.rowBar}>
                        <ProgressBar value={(pct ?? 0) / 100} color={tone(pct)} height={5} />
                      </View>
                    </View>
                    <Text style={[styles.rowPct, { color: pct == null ? colors.textSecondary : tone(pct) }]}>{pct == null ? "—" : `${pct}%`}</Text>
                  </Pressable>
                ))}
              </Card>
            ) : null}
          </Stagger>
        ) : (
          <EmptyState icon="people-outline" title={t("t_noGroups")} />
        )}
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
  content: {
    width: "100%",
    maxWidth: MAX_CONTENT,
    alignSelf: "center",
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: space[12],
    gap: space[3],
  },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  chart: { gap: space[3] },
  chartTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: space[2], height: 120 },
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
  rowPct: { ...type.h3, fontFamily: "Inter_700Bold", minWidth: 48, textAlign: "right" },
});
