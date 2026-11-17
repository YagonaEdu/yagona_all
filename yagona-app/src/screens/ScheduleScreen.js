import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, EmptyState, IconButton, Pill, Screen, Segmented, Skeleton } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatClock, formatLongDate, formatMonthYear, formatWeekdayShort, isSameDay, startOfDay, startOfWeekMonday } from "../home/formatters";
import { LESSON_COLORS, lessonBadge, lessonsOn, myLessons } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

export default function ScheduleScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { loading, refreshing, refresh, sources } = useStudentHome();
  const [mode, setMode] = useState("day");
  const [selected, setSelected] = useState(() =>
    startOfDay(route?.params?.day ? new Date(route.params.day) : new Date()),
  );
  const now = new Date();
  const lessons = useMemo(() => myLessons(sources), [sources]);

  const weekStart = startOfWeekMonday(selected);
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(weekStart);
    day.setDate(weekStart.getDate() + i);
    return day;
  });

  return (
    <Screen
      title={t("schedule")}
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      right={<IconButton icon="calendar-outline" label={t("month")} onPress={() => setMode("month")} />}
      refreshing={refreshing}
      onRefresh={refresh}
    >
      {mode !== "month" ? (
        <View style={styles.strip}>
          {week.map((day) => {
            const active = isSameDay(day, selected);
            const isToday = isSameDay(day, now);
            const has = lessonsOn(lessons, day).length > 0;
            return (
              <Pressable
                key={day.toISOString()}
                onPress={() => {
                  setSelected(day);
                  setMode("day");
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.day, isToday && styles.dayToday, active && styles.dayOn]}
              >
                <Text style={[styles.dayName, isToday && styles.dayNameToday, active && styles.dayTextOn]}>
                  {weekdayShort(day, language)}
                </Text>
                <Text style={[styles.dayNum, active && styles.dayTextOn]}>{day.getDate()}</Text>
                <View style={[styles.dayDot, has && styles.dayDotOn, active && has && styles.dayDotActive]} />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {mode !== "month" && !isSameDay(startOfWeekMonday(now), weekStart) ? (
        <Pressable
          onPress={() => setSelected(startOfDay(new Date()))}
          accessibilityRole="button"
          style={({ pressed }) => [styles.todayBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="return-down-back-outline" size={16} color={styles.todayBtnText.color} />
          <Text style={styles.todayBtnText}>{t("dz_backToToday")}</Text>
        </Pressable>
      ) : null}

      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: "day", label: t("day") },
          { value: "week", label: t("week") },
          { value: "month", label: t("month") },
        ]}
      />

      {loading ? <Skeleton height={120} /> : null}
      {!loading && mode === "day" ? (
        <DayView lessons={lessons} day={selected} now={now} navigation={navigation} />
      ) : null}
      {!loading && mode === "week" ? (
        <WeekView lessons={lessons} week={week} now={now} navigation={navigation} />
      ) : null}
      {!loading && mode === "month" ? (
        <MonthView
          lessons={lessons}
          selected={selected}
          onPick={(day) => {
            setSelected(day);
            setMode("day");
          }}
        />
      ) : null}
    </Screen>
  );
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

function weekdayShort(date, language) {
  const label = formatWeekdayShort(date, language);
  return label.charAt(0).toUpperCase() + label.slice(1, 2).toLowerCase();
}

export function LessonRow({ lesson, now, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const badge = lessonBadge(lesson, now, t);
  const accent = colors[LESSON_COLORS[lesson.colorIndex % LESSON_COLORS.length]];
  return (
    <View style={styles.lessonRow}>
      <View style={styles.timeCol}>
        <Text style={styles.timeStart}>{formatClock(lesson.startsAt)}</Text>
        <Text style={styles.timeEnd}>{formatClock(lesson.endsAt)}</Text>
      </View>
      <Card onPress={onPress} accessibilityLabel={lesson.courseName} style={styles.lessonCard}>
        <View style={[styles.lessonBar, { backgroundColor: accent }]} />
        <View style={styles.lessonBody}>
          <View style={styles.lessonHead}>
            <Text style={[styles.lessonName, lesson.cancelled && styles.struck]} numberOfLines={1}>
              {lesson.courseName}
            </Text>
            <Pill label={badge.label} tone={badge.tone} />
          </View>
          <Text style={styles.lessonMeta} numberOfLines={1}>
            {[lesson.online ? t("onlineLesson") : lesson.roomName && t("roomShort", { name: lesson.roomName }), lesson.groupName]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {lesson.teacherName ? <Text style={styles.lessonMeta}>{lesson.teacherName}</Text> : null}
        </View>
      </Card>
    </View>
  );
}

function DayView({ lessons, day, now, navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const list = lessonsOn(lessons, day);
  const tomorrow = new Date(day);
  tomorrow.setDate(day.getDate() + 1);
  const next = lessonsOn(lessons, tomorrow).filter((lesson) => !lesson.cancelled);

  return (
    <>
      <Text style={styles.dayHeading}>
        {capitalize(formatLongDate(day, language))} · {t("lessonsCount", { count: list.length })}
      </Text>
      {!list.length ? <EmptyState icon="cafe-outline" title={t("noClassesDay")} /> : null}
      {list.map((lesson) => (
        <LessonRow
          key={lesson.id}
          lesson={lesson}
          now={now}
          onPress={() => navigation.navigate("Lesson", { id: lesson.id })}
        />
      ))}
      {next.length ? (
        <View style={styles.tomorrow}>
          <Ionicons name="calendar-outline" size={22} color={colors.blue} />
          <View style={styles.flex}>
            <Text style={styles.tomorrowTitle}>{t("tomorrowLessons", { count: next.length })}</Text>
            <Text style={styles.tomorrowSub}>
              {t("firstAt", { time: formatClock(next[0].startsAt) })} · {next[0].courseName}
            </Text>
          </View>
        </View>
      ) : null}
    </>
  );
}

function WeekView({ lessons, week, now, navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const days = week.filter((day) => lessonsOn(lessons, day).length);
  if (!days.length) return <EmptyState icon="calendar-outline" title={t("noClassesWeek")} />;
  return days.map((day) => (
    <View key={day.toISOString()} style={styles.weekBlock}>
      <Text style={styles.dayHeading}>{capitalize(formatLongDate(day, language))}</Text>
      {lessonsOn(lessons, day).map((lesson) => (
        <LessonRow
          key={lesson.id}
          lesson={lesson}
          now={now}
          onPress={() => navigation.navigate("Lesson", { id: lesson.id })}
        />
      ))}
    </View>
  ));
}

function MonthView({ lessons, selected, onPick }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [cursor, setCursor] = useState(() => new Date(selected.getFullYear(), selected.getMonth(), 1));
  const today = new Date();
  const first = startOfWeekMonday(cursor);
  const cells = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(first);
    day.setDate(first.getDate() + i);
    return day;
  });
  const title = formatMonthYear(cursor, language);
  const monthLessons = lessons.filter(
    (lesson) => lesson.startsAt.getMonth() === cursor.getMonth() && lesson.startsAt.getFullYear() === cursor.getFullYear(),
  );
  const attended = monthLessons.filter((lesson) => lesson.attendance === "present" || lesson.attendance === "late").length;
  const missed = monthLessons.filter((lesson) => lesson.attendance === "absent").length;

  const shift = (delta) => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1));

  return (
    <>
      <Card style={styles.month}>
        <View style={styles.monthHead}>
          <IconButton icon="chevron-back" label={t("prevMonth")} onPress={() => shift(-1)} />
          <Text style={styles.monthTitle}>{title.charAt(0).toUpperCase() + title.slice(1)}</Text>
          <IconButton icon="chevron-forward" label={t("nextMonth")} onPress={() => shift(1)} />
        </View>
        <View style={styles.grid}>
          {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((key) => (
            <Text key={key} style={styles.gridHead}>
              {t(`wd_${key}`)}
            </Text>
          ))}
          {cells.map((day) => {
            const inMonth = day.getMonth() === cursor.getMonth();
            const dayLessons = lessonsOn(lessons, day);
            const absent = dayLessons.some((lesson) => lesson.attendance === "absent");
            const isToday = isSameDay(day, today);
            return (
              <Pressable
                key={day.toISOString()}
                onPress={() => onPick(day)}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={formatLongDate(day, language)}
              >
                <View style={[styles.cellInner, isToday && styles.cellToday]}>
                  <Text style={[styles.cellText, !inMonth && styles.cellOut, isToday && styles.cellTodayText]}>
                    {day.getDate()}
                  </Text>
                </View>
                {dayLessons.length ? (
                  <View style={[styles.cellDot, { backgroundColor: absent ? colors.red : colors.teal }]} />
                ) : (
                  <View style={styles.cellDotEmpty} />
                )}
              </Pressable>
            );
          })}
        </View>
      </Card>
      <View style={styles.statsRow}>
        <Card style={styles.stat}>
          <Text style={styles.statNum}>{monthLessons.length}</Text>
          <Text style={styles.statLabel}>{t("lessonsInMonth")}</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={[styles.statNum, { color: colors.teal }]}>{attended}</Text>
          <Text style={styles.statLabel}>{t("attended")}</Text>
        </Card>
        <Card style={styles.stat}>
          <Text style={[styles.statNum, { color: colors.red }]}>{missed}</Text>
          <Text style={styles.statLabel}>{t("missed")}</Text>
        </Card>
      </View>
    </>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  strip: { flexDirection: "row", gap: 6 },
  day: {
    flex: 1,
    minHeight: 68,
    borderRadius: radius.l,
    backgroundColor: c.surface,
    paddingHorizontal: 2,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "space-between",
  },
  dayToday: { borderWidth: 1.5, borderColor: c.teal },
  dayOn: { backgroundColor: c.accentSurface, borderColor: c.accentSurface },
  dayNameToday: { color: c.teal, fontFamily: "Inter_700Bold" },
  todayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    minHeight: 36,
    paddingHorizontal: space[3],
    borderRadius: 999,
    backgroundColor: c.softTeal,
  },
  todayBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.teal },
  dayName: { fontSize: 12, lineHeight: 16, fontFamily: "Inter_500Medium", color: c.textSecondary, textAlign: "center" },
  dayNum: {
    fontSize: 18,
    lineHeight: 22,
    fontFamily: "Inter_700Bold",
    color: c.textPrimary,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  dayTextOn: { color: c.onPrimary },
  dayDot: { width: 6, height: 6, borderRadius: 3, alignSelf: "center", backgroundColor: "transparent" },
  dayDotOn: { backgroundColor: c.teal },
  dayDotActive: { backgroundColor: c.teal },
  dayHeading: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  lessonRow: { flexDirection: "row", gap: space[3] },
  timeCol: { width: 50, paddingTop: 2 },
  timeStart: { fontSize: 16, fontFamily: "Inter_700Bold", color: c.textPrimary, fontVariant: ["tabular-nums"] },
  timeEnd: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary, fontVariant: ["tabular-nums"] },
  lessonCard: { flex: 1, flexDirection: "row", padding: 0, overflow: "hidden" },
  lessonBar: { width: 4, borderRadius: 2, marginVertical: 14, marginLeft: 0 },
  lessonBody: { flex: 1, padding: space[4], gap: 3 },
  lessonHead: { flexDirection: "row", alignItems: "center", gap: space[2], justifyContent: "space-between" },
  lessonName: { ...type.body, flexShrink: 1, fontFamily: "Inter_700Bold", color: c.textPrimary },
  struck: { textDecorationLine: "line-through", color: c.textSecondary },
  lessonMeta: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  tomorrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.xl,
    backgroundColor: c.softBlue,
    marginTop: space[2],
  },
  tomorrowTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  tomorrowSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  weekBlock: { gap: space[3] },
  month: { gap: space[3] },
  monthHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthTitle: { ...type.h3, color: c.textPrimary },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  gridHead: {
    width: `${100 / 7}%`,
    textAlign: "center",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: c.textSecondary,
    marginBottom: 6,
  },
  cell: { width: `${100 / 7}%`, alignItems: "center", paddingVertical: 3, gap: 2 },
  cellInner: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  cellToday: { backgroundColor: c.accentSurface },
  cellText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  cellTodayText: { color: c.onPrimary },
  cellOut: { color: c.textMuted },
  cellDot: { width: 5, height: 5, borderRadius: 3 },
  cellDotEmpty: { width: 5, height: 5 },
  statsRow: { flexDirection: "row", gap: space[3] },
  stat: { flex: 1, alignItems: "center", paddingVertical: space[4] },
  statNum: { ...type.h2, color: c.textPrimary },
  statLabel: { fontSize: 12, fontFamily: "Inter_500Medium", color: c.textSecondary, textAlign: "center" },
});
