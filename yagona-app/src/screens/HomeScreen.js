import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import CentersSheet from "../components/CentersSheet";
import {
  Avatar,
  Card,
  DemoNote,
  IconButton,
  IconTile,
  Pill,
  PrimaryButton,
  ProgressBar,
  Screen,
  SectionTitle,
  Skeleton,
} from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useVocab } from "../data/useVocab";
import { useStudentHome } from "../home/StudentHomeProvider";
import { firstName, formatClock, formatDayMonth, formatLongDate, isSameDay } from "../home/formatters";
import { dueLabel, lessonsOn, myLessons } from "../home/lessons";
import { BrandPattern, GirihBand } from "../components/BrandPattern";
import { Mascot } from "../components/Mascot";
import { gradients } from "../gradients";
import { Float, PopIn } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { assignmentSubtitle } from "./StudyScreen";
import { radius, space, type, useStyles, useTheme } from "../theme";

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export default function HomeScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { loading, refreshing, fatal, view, retry, refresh, currentCenter, memberships, sources } = useStudentHome();
  const study = useStudy();
  const vocab = useVocab();
  const [centersOpen, setCentersOpen] = useState(false);
  const now = useMemo(() => new Date(), [view]);

  const open = study.assignments.filter((item) => item.status === "new" || item.status === "rework");
  const todo = [...open]
    .sort((a, b) => (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity))
    .slice(0, 3);
  // One concrete line about the day instead of a generic greeting card.
  const todayCount = useMemo(
    () => lessonsOn(myLessons(sources), now).filter((lesson) => !lesson.cancelled).length,
    [sources, now],
  );

  if (fatal && !view) {
    return (
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <View style={styles.errorBox}>
          <IconTile icon="cloud-offline-outline" tone="red" size={56} />
          <Text style={styles.errorTitle}>{t("homeLoadError")}</Text>
          <Text style={styles.errorBody}>{t("homeLoadHint")}</Text>
          <PrimaryButton title={t("tryAgain")} onPress={retry} />
        </View>
      </SafeAreaView>
    );
  }

  const name = view?.greetingName || view?.avatarName || t("studentFallback");
  const canSwitch = memberships.length > 1;

  // Order: what is next (lesson), what to do (tasks), what needs attention
  // (payment), what is new (grade), then attendance. One calm card style.
  return (
    <>
      <Screen
        refreshing={refreshing}
        onRefresh={() => {
          refresh();
          study.reload();
        }}
      >
        {/* Date as a kicker, the greeting with a first name, the centre below.
            No waving hand: the time of day already says hello. */}
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text style={styles.kicker} numberOfLines={1}>
              {capitalize(formatLongDate(now, language))}
            </Text>
            <Text style={styles.hello} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {`${t(greetingKey(now))}, ${firstName(name, name)}`}
            </Text>
            <Pressable
              onPress={() => setCentersOpen(true)}
              disabled={!currentCenter?.tenant_name}
              accessibilityRole="button"
              accessibilityLabel={t("myCenters")}
              style={({ pressed }) => [styles.dateRow, pressed && styles.pressed]}
            >
              <View style={styles.centerDot} />
              <Text style={styles.date} numberOfLines={1}>
                {currentCenter?.tenant_name || ""}
              </Text>
              {canSwitch ? <Ionicons name="chevron-down" size={14} color={colors.textSecondary} /> : null}
            </Pressable>
          </View>
          <IconButton
            icon="notifications-outline"
            label={t("notifications")}
            badge={study.unread > 0}
            onPress={() => navigation.navigate("Notifications")}
          />
          <Pressable onPress={() => navigation.navigate("Profile")} accessibilityRole="button" accessibilityLabel={t("profile")}>
            <Avatar name={view?.avatarName || name} size={44} />
          </Pressable>
        </View>

        {!loading ? (
          <View style={styles.dayLine}>
            <Text style={styles.dayLineText}>
              {todayCount ? t("dz_lessonsToday", { count: todayCount }) : t("dz_noLessonsToday")}
            </Text>
            <View style={styles.dayLineSep} />
            <Text style={styles.dayLineText}>
              {open.length ? t("dz_tasksOpen", { count: open.length }) : t("dz_tasksNone")}
            </Text>
          </View>
        ) : null}

        <TutorCard onPress={() => navigation.navigate("Tutor")} />

        {loading ? <Skeleton height={190} /> : <NextLesson navigation={navigation} now={now} />}

        {/* One tap to the things students look for most: the full schedule
            (no longer a tab), today's words and the exams. */}
        <View style={styles.quick}>
          <QuickButton
            icon="calendar-clear-outline"
            label={t("dz_quickSchedule")}
            onPress={() => navigation.navigate("Schedule")}
          />
          <QuickButton
            icon="language-outline"
            label={t("dz_quickWords")}
            count={vocab.due}
            onPress={() => navigation.navigate(vocab.due ? "Vocab" : "Practice")}
          />
          <QuickButton
            icon="document-text-outline"
            label={t("dz_quickExams")}
            count={study.exams.filter((exam) => exam.status !== "done").length}
            onPress={() => navigation.navigate("Practice")}
          />
        </View>

        <SectionTitle
          title={t("doToday")}
          action={t("all")}
          onAction={() => navigation.navigate("Study", { section: "assignments" })}
        />
        {study.assignmentsDemo && todo.length ? <DemoNote /> : null}
        {study.loading ? <Skeleton height={76} /> : null}
        {!study.loading && !todo.length ? (
          <View style={styles.doneRow}>
            <Ionicons name="checkmark-circle" size={20} color={colors.teal} />
            <Text style={[styles.doneText, styles.flex]}>{t("nothingToDo")}</Text>
          </View>
        ) : null}
        {/* Tasks as one list, nearest deadline first. The deadline is coloured
            text on the right, not one more pill. */}
        {todo.length ? (
          <View style={styles.list}>
            {todo.map((item, index) => {
              const due = dueLabel(item.dueAt, now, t, language);
              const dueColor = due.tone === "red" ? colors.red : due.tone === "amber" ? colors.amber : colors.textSecondary;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => navigation.navigate("Assignment", { id: item.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.title}. ${due.label}`}
                  style={({ pressed }) => [styles.listRow, index > 0 && styles.listDivider, pressed && styles.rowPressed]}
                >
                  <View style={[styles.listMark, { backgroundColor: item.status === "rework" ? colors.amber : colors.blue }]} />
                  <View style={styles.flex}>
                    <Text style={styles.taskTitle} numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text style={styles.taskSub} numberOfLines={1}>
                      {assignmentSubtitle(item, t)}
                    </Text>
                  </View>
                  <Text style={[styles.dueText, { color: dueColor }]} numberOfLines={1}>
                    {due.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {view?.subscription && !view.subscription.error && view.subscription.total && view.subscription.urgent ? (
          <Card style={styles.task} onPress={() => navigation.navigate("Payment")} accessibilityLabel={t("payment")}>
            <IconTile icon="layers-outline" tone="amber" />
            <View style={styles.flex}>
              <Text style={styles.taskTitle}>{view.subscription.name || t("myPackage")}</Text>
              <Text style={styles.taskSub}>
                {t("lessonsRemaining", {
                  remaining: view.subscription.remaining,
                  total: view.subscription.total,
                })}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </Card>
        ) : null}

        {study.newGrade ? (
          <Card
            onPress={() => navigation.navigate("Progress")}
            style={styles.task}
            accessibilityLabel={t("newGrade", { course: study.newGrade.course })}
          >
            <View style={styles.gradeBox}>
              <Text style={styles.gradeValue}>{study.newGrade.score}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.taskTitle} numberOfLines={1}>
                {t("newGrade", { course: study.newGrade.course })}
              </Text>
              <Text style={styles.taskSub} numberOfLines={1}>
                {t("newGradeSub", { title: study.newGrade.title, max: study.newGrade.max })}
              </Text>
            </View>
          </Card>
        ) : null}

        {study.demo || study.streak.days > 0 || study.streak.week.some(Boolean) ? (
          <StreakCard streak={study.streak} />
        ) : null}
        {study.groupGoal ? <GroupGoalCard goal={study.groupGoal} /> : null}
        {study.praise ? <PraiseCard praise={study.praise} /> : null}
      </Screen>
      <CentersSheet visible={centersOpen} onClose={() => setCentersOpen(false)} navigation={navigation} />
    </>
  );
}

function QuickButton({ icon, label, count, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}: ${count}` : label}
      style={({ pressed }) => [styles.quickBtn, pressed && styles.rowPressed]}
    >
      <View>
        <Ionicons name={icon} size={22} color={colors.textPrimary} />
        {count ? (
          <View style={styles.quickBadge}>
            <Text style={styles.quickBadgeText}>{count > 99 ? "99+" : count}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.quickLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

// «Доброе утро» / «Добрый день» / «Добрый вечер» by the phone's clock.
function greetingKey(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "helloMorning";
  if (hour >= 12 && hour < 18) return "helloDay";
  return "helloEvening";
}

// AI Ustoz: the personal tutor, one tap from the top of Home.
function TutorCard({ onPress }) {
  const { t } = useLanguage();
  const tutor = useStyles(makeTutorStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("tutorHomeTitle")}
      style={({ pressed }) => [tutor.card, pressed && { opacity: 0.92 }]}
    >
      <Mascot size={62} mood="happy" />
      <View style={tutor.body}>
        <Text style={tutor.title}>{t("tutorHomeTitle")}</Text>
        <Text style={tutor.text} numberOfLines={2}>
          {t("tutorHomeBody")}
        </Text>
        <View style={tutor.cta}>
          <Ionicons name="sparkles" size={14} color="#14275E" />
          <Text style={tutor.ctaText}>{t("tutorHomeCta")}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const makeTutorStyles = () => ({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.xxl,
    backgroundColor: "#14275E",
    backgroundImage: gradients.night,
    overflow: "hidden",
  },
  body: { flex: 1, gap: 4 },
  title: { ...type.h3, color: "#fff" },
  text: { ...type.caption, color: "rgba(255,255,255,0.82)", lineHeight: 17 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  ctaText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#14275E" },
});

function StreakCard({ streak }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Card style={styles.streak}>
      <View style={styles.task}>
        <Float distance={3} duration={1800}>
          <IconTile icon="flame-outline" tone="amber" />
        </Float>
        <View style={styles.flex}>
          <Text style={styles.taskSub}>{t("yourStreak")}</Text>
          <Text style={styles.taskTitle}>{t("streakDays", { count: streak.days })}</Text>
        </View>
        {streak.girih != null ? <Pill label={t("girihCount", { count: streak.girih })} tone="amber" /> : null}
      </View>
      <View style={styles.weekRow}>
        {streak.week.map((done, index) => (
          <View key={WEEK[index]} style={styles.weekDay}>
            <PopIn delay={done ? 300 + index * 90 : 0}>
              <View style={[styles.weekDot, done && styles.weekDotOn]}>
                {done ? <Ionicons name="checkmark" size={14} color={colors.onPrimary} /> : null}
              </View>
            </PopIn>
            <Text style={styles.weekLabel}>{t(`wd_${WEEK[index]}`)}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.taskSub}>
        {streak.freezes ? t("streakFreezeHint", { count: streak.freezes }) : t("streakRealHint")}
      </Text>
    </Card>
  );
}

function GroupGoalCard({ goal }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Card style={styles.goal}>
      <View style={styles.task}>
        <IconTile icon="people-outline" tone="teal" />
        <View style={styles.flex}>
          <Text style={styles.taskTitle}>{t("groupGoalTitle", { group: goal.group })}</Text>
          <Text style={styles.taskSub}>{goal.title}</Text>
        </View>
        <Text style={styles.goalPct}>{goal.percent}%</Text>
      </View>
      <ProgressBar value={goal.percent / 100} color={colors.teal} />
      <Text style={styles.taskSub}>{t("groupGoalLeft", { count: goal.groupLeft, mine: goal.mineLeft })}</Text>
    </Card>
  );
}

function PraiseCard({ praise }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Card style={styles.task}>
      <View style={styles.praiseAvatar}>
        <Text style={styles.praiseInitials}>{praise.initials}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.taskTitle} numberOfLines={1}>
          {praise.from}: «{praise.text}»
        </Text>
        <Text style={styles.taskSub} numberOfLines={1}>
          {praise.reason} · {praise.ago}
        </Text>
      </View>
      <Ionicons name="heart" size={20} color={colors.red} />
    </Card>
  );
}

function NextLesson({ navigation, now }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view } = useStudentHome();
  const data = view?.nextLesson;
  const lesson = data?.lesson;

  if (!lesson || data.kind === "empty") {
    return (
      <Card style={styles.task}>
        <IconTile icon="cafe-outline" tone="blue" />
        <View style={styles.flex}>
          <Text style={styles.taskTitle}>{t("noClassesToday")}</Text>
          <Text style={styles.taskSub}>{t("allDoneToday")}</Text>
        </View>
      </Card>
    );
  }

  let when;
  if (data.kind === "live") when = t("remainingMin", { count: lesson.remainingMin });
  else if (data.kind === "cancelled") when = t("lessonCancelled");
  else if (lesson.startsInMin < 6 * 60) {
    const h = Math.floor(lesson.startsInMin / 60);
    const m = lesson.startsInMin % 60;
    when = h ? t("inHoursMin", { h, m }) : t("startsInMin", { count: m });
  } else if (isSameDay(lesson.startsAt, now)) when = t("todayAt", { time: formatClock(lesson.startsAt) });
  else if (isSameDay(lesson.startsAt, new Date(now.getTime() + 86400000))) {
    when = t("tomorrowAt", { time: formatClock(lesson.startsAt) });
  } else when = `${formatDayMonth(lesson.startsAt, language)}, ${formatClock(lesson.startsAt)}`;

  const place = lesson.online ? t("onlineLesson") : lesson.roomName ? t("roomShort", { name: lesson.roomName }) : "";
  const meta = [place, lesson.teacherName].filter(Boolean).join(" · ");

  // A lesson "ticket": the start time is the biggest thing on the screen,
  // because that is what a student checks. Girih ornament in the corner and
  // a frieze along the bottom edge carry the brand instead of a gradient.
  return (
    <Pressable
      onPress={() => navigation.navigate("Lesson", { id: lesson.id })}
      accessibilityRole="button"
      accessibilityLabel={`${lesson.courseName}. ${when}`}
      style={({ pressed }) => [
        styles.lesson,
        data.kind === "cancelled" && styles.lessonCancelled,
        pressed && styles.pressed,
      ]}
    >
      <BrandPattern size={190} opacity={0.22} style={styles.lessonPattern} />
      <View style={styles.lessonTop}>
        <Text style={styles.lessonKicker}>{data.kind === "live" ? t("inProgress") : t("nearestLesson")}</Text>
        <View style={[styles.whenPill, data.kind === "live" && styles.whenLive]}>
          <Text style={styles.whenText}>{when}</Text>
        </View>
      </View>
      <View style={styles.ticket}>
        <View style={styles.ticketTime}>
          <Text style={[styles.bigTime, data.kind === "cancelled" && styles.struck]}>{formatClock(lesson.startsAt)}</Text>
          <Text style={styles.untilTime}>{t("dz_ticketUntil", { time: formatClock(lesson.endsAt) })}</Text>
        </View>
        <View style={styles.ticketRule} />
        <View style={styles.flex}>
          <Text style={styles.lessonTitle} numberOfLines={2}>
            {lesson.courseName}
          </Text>
          {meta ? (
            <Text style={styles.lessonMeta} numberOfLines={2}>
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
      {data.kind !== "cancelled" ? (
        <View style={styles.lessonActions}>
          <Pressable
            onPress={() => navigation.navigate("Absence", { id: lesson.id })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.lessonBtn, styles.lessonBtnLight, pressed && styles.pressed]}
          >
            <Text style={styles.lessonBtnDark}>{t("wontCome")}</Text>
          </Pressable>
          <Pressable
            onPress={() => navigation.navigate("Study", { section: "materials" })}
            accessibilityRole="button"
            style={({ pressed }) => [styles.lessonBtn, styles.lessonBtnGhost, pressed && styles.pressed]}
          >
            <Ionicons name="document-text-outline" size={18} color={colors.onPrimary} />
            <Text style={styles.lessonBtnLightText}>{t("materials")}</Text>
          </Pressable>
        </View>
      ) : null}
      <GirihBand style={styles.lessonBand} color="rgba(43,196,176,0.28)" />
    </Pressable>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8 },
  header: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: space[2] },
  kicker: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.teal, letterSpacing: 0.2 },
  hello: { ...type.h1, fontSize: 22, lineHeight: 28, color: c.textPrimary, marginTop: 2 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 28 },
  centerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.teal },
  date: { ...type.bodySmall, fontFamily: "Inter_500Medium", color: c.textSecondary, flexShrink: 1 },
  dayLine: { flexDirection: "row", alignItems: "center", gap: space[3], marginTop: -space[1] },
  dayLineText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary, fontVariant: ["tabular-nums"] },
  dayLineSep: { width: 1, height: 14, backgroundColor: c.border },
  list: {
    backgroundColor: c.surface,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  listRow: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4], minHeight: 64 },
  listDivider: { borderTopWidth: 1, borderTopColor: c.border },
  rowPressed: { backgroundColor: c.softGray },
  listMark: { width: 3, alignSelf: "stretch", borderRadius: 2 },
  dueText: { fontSize: 13, fontFamily: "Inter_600SemiBold", maxWidth: 120, textAlign: "right" },
  doneRow: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2] },
  doneText: { ...type.body, fontFamily: "Inter_500Medium", color: c.textSecondary },
  quick: { flexDirection: "row", gap: space[3] },
  quickBtn: {
    flex: 1,
    minHeight: 72,
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: space[2],
  },
  quickLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  quickBadge: {
    position: "absolute",
    top: -6,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.surface,
  },
  quickBadgeText: { fontSize: 10, fontFamily: "Inter_700Bold", color: c.onPrimary },
  streak: { gap: space[4] },
  weekRow: { flexDirection: "row", justifyContent: "space-between" },
  weekDay: { alignItems: "center", gap: 6 },
  weekDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  weekDotOn: { backgroundColor: c.teal, borderColor: c.teal },
  weekLabel: { fontSize: 12, fontFamily: "Inter_500Medium", color: c.textSecondary },
  goal: { gap: space[3] },
  goalPct: { ...type.h3, fontFamily: "Inter_700Bold", color: c.teal },
  praiseAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.softViolet,
    alignItems: "center",
    justifyContent: "center",
  },
  praiseInitials: { fontSize: 15, fontFamily: "Inter_700Bold", color: c.violet },
  gradeBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: c.softTeal,
    alignItems: "center",
    justifyContent: "center",
  },
  gradeValue: { fontSize: 17, fontFamily: "Inter_700Bold", color: c.teal },
  lesson: {
    backgroundColor: c.brandSurface,
    borderRadius: radius.xxl,
    padding: space[5],
    paddingBottom: space[6],
    gap: space[3],
    overflow: "hidden",
  },
  lessonPattern: { position: "absolute", right: -70, top: -70 },
  lessonBand: { position: "absolute", left: space[5], bottom: 6 },
  lessonCancelled: { backgroundColor: c.textSecondary },
  lessonTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  whenPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  whenLive: { backgroundColor: c.teal },
  whenText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: c.onPrimary, fontVariant: ["tabular-nums"] },
  lessonKicker: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.7)", letterSpacing: 0.3 },
  ticket: { flexDirection: "row", alignItems: "center", gap: space[4] },
  ticketTime: { minWidth: 82 },
  bigTime: { fontSize: 34, lineHeight: 38, fontFamily: "Inter_700Bold", color: c.onPrimary, fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
  untilTime: { fontSize: 13, fontFamily: "Inter_500Medium", color: "rgba(255,255,255,0.7)", fontVariant: ["tabular-nums"] },
  ticketRule: { width: 1, alignSelf: "stretch", backgroundColor: "rgba(255,255,255,0.18)" },
  struck: { textDecorationLine: "line-through" },
  lessonTitle: { ...type.h3, fontSize: 18, lineHeight: 23, fontFamily: "Inter_700Bold", color: c.onPrimary },
  lessonMeta: { ...type.bodySmall, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  lessonActions: { flexDirection: "row", gap: space[3], marginTop: space[3] },
  lessonBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.l,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  lessonBtnLight: { backgroundColor: "#FFFFFF" },
  lessonBtnGhost: { backgroundColor: "rgba(255,255,255,0.14)" },
  lessonBtnDark: { ...type.button, fontSize: 15, color: "#14275E" },
  lessonBtnLightText: { ...type.button, fontSize: 15, color: c.onPrimary },
  task: { flexDirection: "row", alignItems: "center", gap: space[3] },
  taskTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  taskSub: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary, marginTop: 2 },
  safe: { flex: 1, backgroundColor: c.background },
  errorBox: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: space[6], gap: space[3] },
  errorTitle: { ...type.h2, color: c.textPrimary, textAlign: "center" },
  errorBody: { ...type.body, color: c.textSecondary, textAlign: "center", marginBottom: space[3] },
});
