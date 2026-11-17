import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { openWebLink } from "../openLink";
import { Card, EmptyState, IconButton, IconTile, ListRow, Pill, PrimaryButton, ProgressBar, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { formatClock, formatDayMonth, formatLongDate } from "../home/formatters";
import { Glow } from "../components/motion";
import { GuardNotice, useExamGuard } from "../components/examGuard";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { ASSIGNMENT_STATUS } from "./StudyScreen";

function timeLeft(dueAt, now, t) {
  const minutes = Math.round((dueAt - now) / 60000);
  if (minutes < 0) return t("overdue");
  if (minutes < 60) return t("leftMinutes", { count: minutes });
  if (minutes < 24 * 60) return t("leftHours", { count: Math.round(minutes / 60) });
  return t("leftDays", { count: Math.round(minutes / 1440) });
}

export default function AssignmentScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { assignments, missionStep, advanceMission } = useStudy();
  const item = assignments.find((row) => row.id === route.params?.id);
  const now = new Date();
  useExamGuard("assignment");

  if (!item) {
    return (
      <Screen title={t("assignment")} onBack={navigation.goBack}>
        <EmptyState icon="document-outline" title={t("assignmentNotFound")} />
      </Screen>
    );
  }

  const meta = ASSIGNMENT_STATUS[item.status];
  const canSubmit = item.status === "new" || item.status === "rework";
  const mission = canSubmit ? item.mission : null;
  const stepIndex = mission ? Math.min(missionStep(item), mission.steps.length - 1) : 0;

  // One primary action: the next mission step, or plain «Сдать» without a mission.
  function continueMission() {
    const step = mission.steps[stepIndex];
    if (step.kind === "quiz") navigation.navigate("MissionQuiz", { id: item.id });
    else if (step.kind === "submit") navigation.navigate("Submit", { id: item.id });
    else advanceMission(item.id, mission.startStep);
  }

  const footer = mission ? (
    <Glow color={colors.blue}>
    <PrimaryButton
      title={
        stepIndex === 0 && mission.startStep === 0 && missionStep(item) === 0
          ? t("missionStart", { count: mission.steps.length })
          : t("missionContinue", { n: stepIndex + 1, total: mission.steps.length })
      }
      icon={mission.steps[stepIndex].kind === "submit" ? "camera-outline" : "arrow-forward"}
      onPress={continueMission}
    />
    </Glow>
  ) : canSubmit ? (
    <PrimaryButton
      title={item.status === "rework" ? t("resubmit") : t("submitAssignment")}
      icon="cloud-upload-outline"
      onPress={() => navigation.navigate("Submit", { id: item.id })}
    />
  ) : null;

  return (
    <Screen
      title={t("assignment")}
      onBack={navigation.goBack}
      right={<IconButton icon="notifications-outline" label={t("notifications")} onPress={() => navigation.navigate("Notifications")} />}
      footer={footer}
    >
      <GuardNotice />
      <View style={styles.pills}>
        {item.courseName ? <Pill label={[item.courseName, item.topic].filter(Boolean).join(" · ")} tone="blue" /> : null}
        <Pill label={t(meta.label)} tone={meta.tone} />
      </View>
      <Text style={styles.title}>{item.title}</Text>

      {item.status === "graded" ? (
        <View style={[styles.banner, { backgroundColor: colors.softTeal }]}>
          <Text style={[styles.bigScore, { color: colors.teal }]}>{item.score ?? "—"}</Text>
          <View style={styles.flex}>
            <Text style={[styles.bannerTitle, { color: colors.teal }]}>{t("graded")}</Text>
            <Text style={styles.bannerSub}>{t("outOf", { max: item.maxScore || 100 })}</Text>
          </View>
        </View>
      ) : item.status === "review" ? (
        <View style={[styles.banner, { backgroundColor: colors.softGray }]}>
          <View style={styles.bannerIcon}>
            <Ionicons name="hourglass-outline" size={22} color={colors.textSecondary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.bannerTitle}>{t("statusReview")}</Text>
            <Text style={styles.bannerSub}>
              {item.submittedAt ? t("submittedOn", { date: formatDayMonth(item.submittedAt, language) }) : t("teacherWillCheck")}
            </Text>
          </View>
        </View>
      ) : item.dueAt ? (
        <View style={[styles.banner, { backgroundColor: colors.softAmber }]}>
          <View style={styles.bannerIcon}>
            <Ionicons name="time-outline" size={22} color={colors.amber} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.bannerTitle, { color: colors.amber }]}>{timeLeft(item.dueAt, now, t)}</Text>
            <Text style={styles.bannerSub}>
              {t("dueBy", { date: formatLongDate(item.dueAt, language), time: formatClock(item.dueAt) })}
            </Text>
          </View>
        </View>
      ) : null}

      {mission ? <MissionCard mission={mission} current={stepIndex} /> : null}

      {item.feedback ? (
        <Card style={styles.feedback}>
          <View style={styles.row}>
            <IconTile icon="chatbubble-ellipses-outline" tone={item.status === "rework" ? "amber" : "teal"} size={36} />
            <Text style={styles.cardTitle}>{t("teacherComment")}</Text>
          </View>
          <Text style={styles.body}>{item.feedback}</Text>
        </Card>
      ) : null}

      {item.description ? (
        <Card style={styles.gap}>
          <Text style={styles.cardTitle}>{t("task")}</Text>
          <Text style={styles.body}>{item.description}</Text>
          {item.maxScore ? (
            <View style={styles.pills}>
              <Pill label={t("maxScore", { max: item.maxScore })} tone="gray" />
              <Pill label={t("answerFormats")} tone="gray" />
            </View>
          ) : null}
        </Card>
      ) : null}

      {item.files.length || item.link ? (
        <Card>
          <Text style={[styles.cardTitle, styles.mb]}>{t("teacherFiles")}</Text>
          {item.files.map((file, index) => (
            <ListRow
              key={file.name}
              icon="document-text-outline"
              title={file.name}
              subtitle={file.meta}
              right={<Ionicons name="download-outline" size={20} color={colors.textSecondary} />}
              onPress={file.url ? () => openWebLink(file.url) : undefined}
              last={index === item.files.length - 1 && !item.link}
            />
          ))}
          {item.link ? (
            <ListRow icon="link-outline" title={item.link} onPress={() => openWebLink(item.link)} last />
          ) : null}
        </Card>
      ) : null}

      {canSubmit ? (
        <Card style={styles.ask}>
          <IconTile icon="chatbubble-outline" tone="teal" />
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{t("askTeacher")}</Text>
            <Text style={styles.bannerSub}>{t("askTeacherHint")}</Text>
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}

function MissionCard({ mission, current }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Card style={styles.gap}>
      <View style={styles.row}>
        <Text style={[styles.cardTitle, styles.flex]}>{t("missionTitle", { count: mission.steps.length })}</Text>
        <Pill label={`~${t("minutesPill", { count: mission.minutes })}`} tone="blue" dot={false} />
      </View>
      <ProgressBar value={current / mission.steps.length} color={colors.teal} height={8} />
      {mission.steps.map((step, index) => {
        const done = index < current;
        const now = index === current;
        return (
          <View key={step.title} style={styles.step}>
            <View style={[styles.stepDot, done && styles.stepDone, now && styles.stepNow]}>
              {done ? (
                <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
              ) : (
                <Text style={[styles.stepNum, now && styles.stepNumNow]}>{index + 1}</Text>
              )}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.stepTitle, !done && !now && styles.stepLater]}>{step.title}</Text>
              <Text style={styles.bannerSub}>{step.sub}</Text>
            </View>
            {now ? <Pill label={t("missionNow")} tone="blue" dot={false} /> : null}
          </View>
        );
      })}
    </Card>
  );
}

const makeStyles = (c) => ({
  step: { flexDirection: "row", alignItems: "center", gap: space[3] },
  stepDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.softGray,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDone: { backgroundColor: c.teal },
  stepNow: { backgroundColor: c.blue },
  stepNum: { fontSize: 14, fontFamily: "Inter_700Bold", color: c.textSecondary },
  stepNumNow: { color: c.onPrimary },
  stepTitle: { ...type.body, fontSize: 15, fontFamily: "Inter_700Bold", color: c.textPrimary },
  stepLater: { color: c.textSecondary },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  title: { ...type.h1, color: c.textPrimary },
  banner: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4], borderRadius: radius.xl },
  bannerIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  bannerTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  bannerSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  bigScore: { fontSize: 36, fontFamily: "Inter_700Bold", minWidth: 56 },
  feedback: { gap: space[3] },
  gap: { gap: space[3] },
  mb: { marginBottom: space[3] },
  cardTitle: { ...type.h3, color: c.textPrimary },
  body: { ...type.body, color: c.textPrimary },
  ask: { flexDirection: "row", alignItems: "center", gap: space[3] },
});
