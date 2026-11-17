import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, IconTile, Pill, PrimaryButton } from "../components/ui";
import { Mascot } from "../components/Mascot";
import { Confetti, FadeIn, PopIn } from "../components/motion";
import { gradients, glow } from "../gradients";
import { MISSION_STARS, useStudy } from "../data/StudyProvider";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../theme";
import { COLUMN } from "../layout";

// Figma 4.16 «Миссия пройдена».
export default function MissionDoneScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { assignments, groupGoal, streak } = useStudy();
  const item = assignments.find((row) => row.id === route.params?.id);
  const mission = item?.mission;
  const total = mission?.steps.length || 0;
  const next = assignments.find(
    (row) => row.id !== item?.id && row.mission && (row.status === "new" || row.status === "rework"),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <PopIn style={styles.badge}>
          <Mascot size={130} mood="cheer" />
          <PopIn delay={350} style={styles.check}>
            <Ionicons name="checkmark" size={28} color={colors.onPrimary} />
          </PopIn>
        </PopIn>
        <FadeIn delay={200} style={styles.block}>
        <Text style={styles.title}>{t("missionDone")}</Text>
        {item ? (
          <Text style={styles.body}>
            {t("missionDoneBody", { title: item.title })}
          </Text>
        ) : null}
        </FadeIn>

        <View style={styles.pills}>
          <PopIn delay={420}>
            <Pill label={t("starsPlus", { count: MISSION_STARS })} tone="teal" />
          </PopIn>
          <PopIn delay={500}>
            <Pill label={t("streakPill", { count: streak.days + 1 })} tone="amber" />
          </PopIn>
          {mission ? (
            <PopIn delay={580}>
              <Pill label={t("minutesPill", { count: mission.minutes })} tone="blue" />
            </PopIn>
          ) : null}
        </View>

        <FadeIn delay={650}>
        <Card style={styles.card}>
          <View style={styles.row}>
            <IconTile icon="checkmark" tone="teal" />
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{t("stepsDone", { done: total, total })}</Text>
              <Text style={styles.rowSub}>{t("warmupDone")}</Text>
            </View>
          </View>
          {groupGoal ? (
            <>
              <View style={styles.divider} />
              <View style={styles.row}>
                <IconTile icon="people-outline" tone="amber" />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{t("groupGoalTitle", { group: groupGoal.group })}</Text>
                  <Text style={styles.rowSub}>{t("goalContribution", { percent: groupGoal.percent })}</Text>
                </View>
              </View>
            </>
          ) : null}
        </Card>
        </FadeIn>

        <PrimaryButton title={t("toHome")} onPress={() => navigation.popToTop()} />
        {next ? (
          <Pressable
            onPress={() => navigation.replace("Assignment", { id: next.id })}
            accessibilityRole="button"
            style={styles.link}
            hitSlop={8}
          >
            <Text style={styles.linkText}>{t("nextMission", { title: next.title })}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <Confetti />
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1, minWidth: 0 },
  content: { ...COLUMN, padding: space[5], paddingTop: space[12], gap: space[4], alignItems: "stretch" },
  badge: { alignSelf: "center", width: 150, height: 150, alignItems: "center", justifyContent: "center", marginBottom: space[4] },
  check: {
    position: "absolute",
    right: 4,
    bottom: 8,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.teal,
    backgroundImage: gradients.fresh,
    borderWidth: 3,
    borderColor: c.background,
    boxShadow: glow("#12998B", 0.4),
  },
  badgeSquare: {
    position: "absolute",
    width: 106,
    height: 106,
    borderRadius: 10,
    backgroundColor: c.teal,
  },
  badgeRotated: { transform: [{ rotate: "45deg" }] },
  block: { gap: space[4] },
  title: { ...type.h1, color: c.textPrimary, textAlign: "center" },
  body: { ...type.body, color: c.textSecondary, textAlign: "center" },
  pills: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[2] },
  card: { gap: space[3], marginTop: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rowTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  rowSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  divider: { height: 1, backgroundColor: c.border },
  link: { alignItems: "center", paddingVertical: space[2] },
  linkText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.blue },
});
