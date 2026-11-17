import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  Avatar,
  Card,
  DemoNote,
  EmptyState,
  IconTile,
  ProgressBar,
  Screen,
  SectionTitle,
  Segmented,
} from "../components/ui";
import { DEMO_ACHIEVEMENTS, DEMO_GRADES, DEMO_KNOWLEDGE, DEMO_RATING } from "../data/demo";
import { useStudy } from "../data/StudyProvider";
import { formatDayMonth } from "../home/formatters";
import { Mascot } from "../components/Mascot";
import { Float, PopIn } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Grades come from graded homework on the server. Only the demo account
// shows the sample set.
export function useGrades() {
  const { assignments, assignmentsDemo, demo } = useStudy();
  const graded = assignmentsDemo ? [] : assignments.filter((item) => item.status === "graded" && item.score != null);
  if (!graded.length) return demo ? { ...DEMO_GRADES, demo: true } : null;

  const pct = (item) => Math.round((item.score / (item.maxScore || 100)) * 100);
  const byCourse = new Map();
  graded.forEach((item) => {
    const list = byCourse.get(item.courseName) || [];
    list.push(pct(item));
    byCourse.set(item.courseName, list);
  });
  const all = graded.map(pct);
  const average = Math.round(all.reduce((a, b) => a + b, 0) / all.length);
  return {
    demo: false,
    average,
    delta: 0,
    bars: all.slice(-6).map((value) => value / 100),
    courses: [...byCourse.entries()].map(([name, list], i) => ({
      name: name || "—",
      count: list.length,
      avg: Math.round(list.reduce((a, b) => a + b, 0) / list.length),
      trend: "up",
      color: ["blue", "teal", "amber"][i % 3],
    })),
    recent: graded
      .slice()
      .sort((a, b) => (b.dueAt?.getTime() || 0) - (a.dueAt?.getTime() || 0))
      .slice(0, 6)
      .map((item) => ({
        id: item.id,
        title: [item.courseName, item.title].filter(Boolean).join(" · "),
        date: item.dueAt || new Date(),
        score: item.score,
        max: item.maxScore || 100,
        comment: item.feedback,
        teacher: "",
      })),
  };
}

export function scoreTone(score, max = 100) {
  const pct = score / max;
  if (pct >= 0.85) return "teal";
  if (pct >= 0.6) return "amber";
  return "red";
}

export default function ProgressScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { demo } = useStudy();
  const [section, setSection] = useState(route?.params?.section || "grades");
  // Opened from the level chip on Home: jump to «Достижения».
  useEffect(() => {
    if (route?.params?.section) {
      setSection(route.params.section);
      // Clear it, so «Все» on Home works again the next time too.
      navigation.setParams({ section: undefined });
    }
  }, [route?.params?.section, navigation]);
  return (
    <Screen title={t("progress")} onBack={navigation.goBack}>
      <Segmented
        value={section}
        onChange={setSection}
        options={[
          { value: "grades", label: t("grades") },
          // The server has no knowledge map or group rating yet.
          demo ? { value: "map", label: t("knowledgeMap") } : null,
          { value: "achievements", label: t("achievements") },
          demo ? { value: "rating", label: t("rating") } : null,
        ].filter(Boolean)}
      />
      {section === "grades" ? <Grades navigation={navigation} /> : null}
      {section === "map" ? <KnowledgeMap /> : null}
      {section === "achievements" ? <Achievements /> : null}
      {section === "rating" ? <Rating /> : null}
    </Screen>
  );
}

function Grades({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const grades = useGrades();
  if (!grades) return <EmptyState icon="star-outline" title={t("noGrades")} />;

  return (
    <>
      {grades.demo ? <DemoNote /> : null}
      <View style={styles.avgCard}>
        <View style={styles.flex}>
          <Text style={styles.avgLabel}>{t("averageScore")}</Text>
          <View style={styles.avgRow}>
            <Text style={styles.avg}>{grades.average}</Text>
            {grades.delta ? <Text style={styles.delta}>{t("perMonth", { delta: grades.delta })}</Text> : null}
          </View>
        </View>
        <View style={styles.bars}>
          {grades.bars.map((value, i) => (
            <View
              key={i}
              style={[
                styles.bar,
                { height: 24 + value * 52 },
                i === grades.bars.length - 1 && { backgroundColor: colors.teal },
              ]}
            />
          ))}
        </View>
      </View>

      <Card>
        <Text style={[styles.cardTitle, styles.mb]}>{t("byCourses")}</Text>
        {grades.courses.map((course, i) => (
          <View key={course.name} style={[styles.courseRow, i < grades.courses.length - 1 && styles.mb]}>
            <View style={[styles.courseBar, { backgroundColor: colors[course.color] }]} />
            <View style={styles.flex}>
              <Text style={styles.courseName}>{course.name}</Text>
              <Text style={styles.sub}>{t("gradesCount", { count: course.count })}</Text>
            </View>
            <Text style={styles.courseAvg}>{course.avg}</Text>
            <Ionicons
              name={course.trend === "down" ? "chevron-down" : "chevron-forward"}
              size={18}
              color={course.trend === "down" ? colors.red : colors.teal}
            />
          </View>
        ))}
      </Card>

      <Card>
        <SectionTitle title={t("recent")} />
        <View style={styles.recent}>
          {grades.recent.map((grade) => {
            const tone = scoreTone(grade.score, grade.max);
            return (
              <Pressable
                key={grade.id}
                onPress={() => navigation.navigate("Grade", { grade: { ...grade, date: grade.date.toISOString() } })}
                accessibilityRole="button"
                style={({ pressed }) => [styles.gradeRow, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.scoreTile,
                    { backgroundColor: colors[`soft${tone === "teal" ? "Teal" : tone === "amber" ? "Amber" : "Red"}`] },
                  ]}
                >
                  <Text style={[styles.scoreText, { color: colors[tone] }]}>{grade.score}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.courseName} numberOfLines={1}>
                    {grade.title}
                  </Text>
                  <Text style={styles.sub}>{formatDayMonth(grade.date, language)}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Card>
    </>
  );
}

function KnowledgeMap() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { demo } = useStudy();
  if (!demo) return <EmptyState icon="map-outline" title={t("comingSoon")} />;
  return (
    <>
      <DemoNote />
      <Text style={styles.lead}>{t("knowledgeMapLead")}</Text>
      {DEMO_KNOWLEDGE.map((block) => (
        <Card key={block.course} style={styles.gap}>
          <Text style={styles.cardTitle}>{block.course}</Text>
          {block.topics.map((topic) => {
            const color = topic.level >= 0.8 ? colors.teal : topic.level >= 0.5 ? colors.amber : colors.violet;
            return (
              <View key={topic.name} style={styles.topic}>
                <View style={styles.topicHead}>
                  <Text style={styles.topicName}>{topic.name}</Text>
                  <Text style={[styles.topicPct, { color }]}>{Math.round(topic.level * 100)}%</Text>
                </View>
                <ProgressBar value={topic.level} color={color} height={6} />
              </View>
            );
          })}
        </Card>
      ))}
      <View style={styles.legend}>
        <Legend color={colors.teal} label={t("mastered")} />
        <Legend color={colors.amber} label={t("practice")} />
        <Legend color={colors.violet} label={t("weak")} />
      </View>
    </>
  );
}

function Legend({ color, label }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.sub}>{label}</Text>
    </View>
  );
}

function Achievements() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const navigation = useNavigation();
  const { stars, level, streak, demo, achievements } = useStudy();
  const badges = demo
    ? DEMO_ACHIEVEMENTS
    : (achievements || []).map((item) => ({ ...item, title: t(item.titleKey), body: t(item.bodyKey) }));
  return (
    <>
      {demo ? <DemoNote /> : null}
      <View style={styles.levelHero}>
        <Mascot size={84} mood="happy" />
        <View style={styles.flex}>
          <Text style={styles.levelKicker}>{t("levelShort", { n: level.level })}</Text>
          <Text style={styles.levelName}>{t(level.nameKey)}</Text>
          <View style={styles.levelTrack}>
            <View style={[styles.levelFill, { width: `${Math.round(level.progress * 100)}%` }]} />
          </View>
          <Text style={styles.levelHint}>{t("xpToNext", { count: level.toNext, n: level.level + 1 })}</Text>
        </View>
      </View>
      <Card style={styles.streakCard}>
        <Float distance={3} duration={1800}>
          <IconTile icon="flame-outline" tone="amber" />
        </Float>
        <View style={styles.flex}>
          <Text style={styles.streakTitle}>{t("streakDays", { count: streak.days })}</Text>
          <Text style={styles.streakSub}>
            {streak.girih != null ? t("girihCount", { count: streak.girih }) : t("streakRealHint")}
          </Text>
        </View>
      </Card>
      <Card onPress={() => navigation.navigate("Rewards")} style={styles.shop} accessibilityLabel={t("rewardShop")}>
        <IconTile icon="gift-outline" tone="amber" />
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{t("rewardShop")}</Text>
          <Text style={styles.sub}>{t(demo ? "rewardShopSub" : "rewardShopSubReal", { count: stars })}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      </Card>
      <View style={styles.badges}>
        {badges.map((item, index) => (
          <Card key={item.id} style={[styles.badge, !item.earned && styles.badgeLocked]}>
            <PopIn delay={index * 80}>
              <IconTile icon={item.icon} tone={item.earned ? "blue" : "gray"} size={52} />
            </PopIn>
            <Text style={styles.badgeTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.badgeSub} numberOfLines={2}>
              {item.body}
            </Text>
            {!item.earned ? <ProgressBar value={item.progress} height={5} /> : null}
          </Card>
        ))}
      </View>
    </>
  );
}

function Rating() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { demo } = useStudy();
  if (!demo) return <EmptyState icon="podium-outline" title={t("comingSoon")} />;
  return (
    <>
      <DemoNote />
      <Text style={styles.lead}>{t("ratingLead")}</Text>
      <Card>
        {DEMO_RATING.map((row, i) => (
          <View
            key={row.name}
            style={[styles.rateRow, row.me && styles.rateMe, i < DEMO_RATING.length - 1 && styles.mbSmall]}
          >
            <Text style={[styles.place, i === 0 && { color: colors.amber }]}>{i + 1}</Text>
            <Avatar name={row.name} size={36} color={row.me ? colors.blue : colors.accentSurface} />
            <Text style={[styles.courseName, styles.flex]} numberOfLines={1}>
              {row.name}
              {row.me ? ` · ${t("you")}` : ""}
            </Text>
            <Text style={styles.courseAvg}>{row.score}</Text>
          </View>
        ))}
      </Card>
    </>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  shop: { flexDirection: "row", alignItems: "center", gap: space[3] },
  mb: { marginBottom: space[4] },
  mbSmall: { marginBottom: space[2] },
  gap: { gap: space[3] },
  lead: { ...type.bodySmall, color: c.textSecondary },
  avgCard: {
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: c.brandSurface,
    borderRadius: radius.xxl,
    padding: space[5],
    gap: space[3],
  },
  avgLabel: { ...type.bodySmall, color: "rgba(255,255,255,0.8)" },
  avgRow: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  avg: { fontSize: 52, lineHeight: 58, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  delta: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#7FD8CC", marginBottom: 10 },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  bar: { width: 16, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.28)" },
  cardTitle: { ...type.h3, color: c.textPrimary },
  courseRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  courseBar: { width: 4, height: 38, borderRadius: 2 },
  courseName: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  courseAvg: { ...type.h2, color: c.textPrimary },
  recent: { gap: space[3], marginTop: space[3] },
  gradeRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  scoreTile: { width: 48, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  scoreText: { ...type.h3 },
  topic: { gap: 6 },
  topicHead: { flexDirection: "row", justifyContent: "space-between" },
  topicName: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  topicPct: { fontSize: 13, fontFamily: "Inter_700Bold" },
  legend: { flexDirection: "row", justifyContent: "center", gap: space[4] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  streakCard: { flexDirection: "row", alignItems: "center", gap: space[3] },
  levelHero: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    padding: space[5],
    borderRadius: radius.xxl,
    backgroundColor: c.brandSurface,
  },
  levelKicker: {
    fontSize: 12,
    letterSpacing: 1.2,
    fontFamily: "Inter_700Bold",
    color: "rgba(255,255,255,0.75)",
    textTransform: "uppercase",
  },
  levelName: { ...type.h2, color: "#FFFFFF", marginTop: 2 },
  levelTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.2)",
    marginTop: space[3],
    overflow: "hidden",
  },
  levelFill: { height: 8, borderRadius: 4, backgroundColor: "#FFFFFF" },
  levelHint: { fontSize: 12, fontFamily: "Inter_500Medium", color: "rgba(255,255,255,0.8)", marginTop: 6 },
  streakTitle: { ...type.h3, color: c.textPrimary },
  streakSub: { ...type.bodySmall, color: c.textSecondary },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  badge: { width: "47.5%", gap: space[2] },
  badgeLocked: { opacity: 0.7 },
  badgeTitle: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary },
  badgeSub: { fontSize: 12, fontFamily: "Inter_400Regular", color: c.textSecondary },
  rateRow: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[2], borderRadius: radius.m },
  rateMe: { backgroundColor: c.softBlue },
  place: { width: 20, textAlign: "center", ...type.h3, color: c.textSecondary },
});
