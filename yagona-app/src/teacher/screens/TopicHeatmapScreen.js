// 4.4 «Тепловая карта тем» (Figma): students down, topics across, each cell the
// student's score. The server keeps no separate topics, so each graded homework
// is a topic (its lesson's topic when the homework is tied to a known lesson).
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, Chips, EmptyState, IconTile } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { FadeIn, PopIn, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { StackHeader } from "../components";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

const MAX_TOPICS = 8;
const LOW = 70;

export function heatTone(colors, pct) {
  if (pct == null) return { bg: colors.softGray, fg: colors.textSecondary };
  if (pct >= 85) return { bg: colors.teal, fg: "#FFFFFF" };
  if (pct >= 70) return { bg: colors.softTeal, fg: colors.teal };
  if (pct >= 55) return { bg: colors.amber, fg: "#FFFFFF" };
  return { bg: colors.red, fg: "#FFFFFF" };
}

function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

// Topic × student scores for one group, from graded homework.
export function buildHeatmap(view, group) {
  const students = view.roster(group);
  const lessonTopic = Object.fromEntries((view.lessons || []).filter((l) => l.topic).map((l) => [l.id, l.topic]));
  const graded = view.graded.filter((s) => s.score != null && s.max_score);
  const topics = view.homeworks
    .filter((h) => h.group === group && h.is_published && graded.some((s) => s.homework === h.id))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .slice(-MAX_TOPICS)
    .map((h) => {
      const cells = {};
      graded
        .filter((s) => s.homework === h.id)
        .forEach((s) => {
          cells[s.student] = Math.round(Math.min(1, s.score / s.max_score) * 100);
        });
      const values = Object.values(cells);
      const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
      return { id: h.id, title: lessonTopic[h.lesson] || h.title, cells, avg, low: values.filter((v) => v < LOW).length, n: values.length };
    });
  // Students with scores first; the rest keep the roster order below them.
  const scored = (id) => topics.some((c) => c.cells[id] != null);
  return { students: [...students.filter((s) => scored(s.id)), ...students.filter((s) => !scored(s.id))], topics };
}

export default function TopicHeatmapScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const [group, setGroup] = useState(route.params?.group || view?.groups[0]?.id || null);
  const [picked, setPicked] = useState(null);
  const info = view?.groupsById[group];

  const map = useMemo(() => (view && group ? buildHeatmap(view, group) : null), [view, group]);
  const weakest = map?.topics.reduce((w, c) => (c.avg != null && (!w || c.avg < w.avg) ? c : w), null);
  const focus = map?.topics.find((c) => c.id === picked) || weakest;

  const options = (view?.groups || []).map((g) => ({ value: g.id, label: g.name }));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={t("t_heatmap")}
        sub={[info?.name, view?.courseName(info?.course)].filter(Boolean).join(" · ")}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.textPrimary} />}
      >
        {options.length > 1 ? (
          <Chips
            options={options}
            value={group}
            onChange={(g) => {
              setGroup(g);
              setPicked(null);
            }}
          />
        ) : null}
        {map && !map.topics.length ? <EmptyState icon="grid-outline" title={t("t_heatEmpty")} body={t("t_heatEmptyBody")} /> : null}
        {map?.topics.length ? (
          <Stagger key={group} gap={space[3]}>
            <Card style={styles.card}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View>
                  <View style={styles.line}>
                    <View style={styles.nameCell} />
                    {map.topics.map((c) => (
                      <Pressable key={c.id} onPress={() => setPicked(c.id)} style={styles.headCell} accessibilityRole="button" accessibilityLabel={c.title}>
                        <Text style={[styles.head, focus?.id === c.id && styles.headOn]} numberOfLines={1}>
                          {c.title}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {map.students.map((s, r) => (
                    <View key={s.id} style={styles.line}>
                      <Pressable onPress={() => navigation.navigate("StudentCard", { id: s.id })} style={styles.nameCell} accessibilityRole="button" accessibilityLabel={s.full_name}>
                        <Text style={styles.name}>{initials(s.full_name)}</Text>
                      </Pressable>
                      {map.topics.map((c, i) => {
                        const pct = c.cells[s.id];
                        const tone = heatTone(colors, pct);
                        return (
                          <Pressable key={c.id} onPress={() => setPicked(c.id)} style={styles.cellWrap} accessibilityLabel={`${s.full_name}, ${c.title}: ${pct ?? "—"}`}>
                            <PopIn delay={120 + r * 40 + i * 25}>
                              <View style={[styles.cell, { backgroundColor: tone.bg }, focus?.id === c.id && styles.cellOn]}>
                                <Text style={[styles.cellText, { color: tone.fg }]}>{pct ?? "—"}</Text>
                              </View>
                            </PopIn>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                  <View style={[styles.line, styles.avgLine]}>
                    <View style={styles.nameCell}>
                      <Text style={styles.avgLabel}>{t("t_heatAvg")}</Text>
                    </View>
                    {map.topics.map((c) => (
                      <View key={c.id} style={styles.cellWrap}>
                        <Text style={[styles.avg, { color: c.avg == null ? colors.textSecondary : c.avg >= 70 ? colors.teal : c.avg >= 55 ? colors.amber : colors.red }]}>
                          {c.avg == null ? "—" : `${c.avg}%`}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              </ScrollView>
            </Card>

            <View style={styles.legend}>
              {[
                [90, "85+"],
                [75, "70–84"],
                [60, "55–69"],
                [10, "<55"],
              ].map(([p, label]) => (
                <View key={label} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: heatTone(colors, p).bg }]} />
                  <Text style={styles.sub}>{label}</Text>
                </View>
              ))}
            </View>

            {focus ? (
              <FadeIn key={focus.id}>
                <Card style={styles.focus}>
                  <View style={styles.focusTop}>
                    <IconTile icon={focus.avg != null && focus.avg < LOW ? "alert-circle-outline" : "star-outline"} tone={focus.avg != null && focus.avg < LOW ? "red" : "teal"} size={40} />
                    <View style={styles.flex}>
                      <Text style={styles.focusTitle} numberOfLines={2}>
                        {`${focus.title} · ${focus.avg ?? "—"}%`}
                      </Text>
                      <Text style={styles.sub}>{t("t_heatBelow", { n: focus.low, total: focus.n, pct: LOW })}</Text>
                    </View>
                  </View>
                  <View style={styles.actions}>
                    <View style={styles.flex}>
                      <PrimaryButton variant="outline" tone="teal" title={t("t_heatOpen")} onPress={() => navigation.navigate("TeacherHomework", { id: focus.id })} />
                    </View>
                    <View style={styles.flex}>
                      <PrimaryButton tone="teal" title={t("t_heatGive")} onPress={() => navigation.navigate("NewHomework", { group })} />
                    </View>
                  </View>
                </Card>
              </FadeIn>
            ) : null}
          </Stagger>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const CELL = 50;

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  card: { padding: space[3] },
  line: { flexDirection: "row", alignItems: "center" },
  nameCell: { width: 36, height: 40, justifyContent: "center" },
  name: { fontSize: 12, fontFamily: "Inter_700Bold", color: c.textPrimary },
  headCell: { width: CELL, paddingHorizontal: 2, paddingBottom: 6 },
  head: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: c.textSecondary, textAlign: "center" },
  headOn: { color: c.textPrimary, fontFamily: "Inter_700Bold" },
  cellWrap: { width: CELL, height: 40, padding: 3, alignItems: "center", justifyContent: "center" },
  cell: { width: CELL - 6, height: 34, borderRadius: radius.s, alignItems: "center", justifyContent: "center" },
  cellOn: { borderWidth: 2, borderColor: c.navy },
  cellText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  avgLine: { borderTopWidth: 1, borderTopColor: c.border, marginTop: space[1] },
  avgLabel: { fontSize: 12, fontFamily: "Inter_700Bold", color: c.textSecondary },
  avg: { fontSize: 12, fontFamily: "Inter_700Bold" },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  focus: { gap: space[3] },
  focusTop: { flexDirection: "row", alignItems: "center", gap: space[3] },
  focusTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  actions: { flexDirection: "row", gap: space[2] },
});
