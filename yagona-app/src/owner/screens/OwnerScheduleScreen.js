import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, IconButton, Pill, Screen } from "../../components/ui";
import { formatClock, formatDayMonth, formatLongDate, formatWeekdayShort, isSameDay, startOfDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { listPath, useQuery } from "../useQuery";
import { QueryState, statusPill } from "../ui";
import { radius, space, type, useStyles, useTheme } from "../../theme";

function mondayOf(date) {
  const day = startOfDay(date);
  const shift = (day.getDay() + 6) % 7;
  day.setDate(day.getDate() - shift);
  return day;
}

function addDays(date, count) {
  const next = new Date(date);
  next.setDate(next.getDate() + count);
  return next;
}

export default function OwnerScheduleScreen() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const today = useMemo(() => startOfDay(new Date()), []);
  const [selected, setSelected] = useState(today);
  const weekStart = useMemo(() => mondayOf(selected), [selected]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const lessons = useQuery(
    listPath("/lessons", {
      starts_at_from: weekStart.toISOString(),
      starts_at_to: addDays(weekStart, 7).toISOString(),
      ordering: "starts_at",
    }),
    { list: true },
  );
  const week = lessons.data || [];
  const dayLessons = week.filter((lesson) => isSameDay(new Date(lesson.starts_at), selected));

  return (
    <Screen title={t("ownTabSchedule")} refreshing={lessons.refreshing} onRefresh={lessons.refresh}>
      <View style={styles.weekHead}>
        <IconButton icon="chevron-back" label={t("ownPrevWeek")} onPress={() => setSelected(addDays(selected, -7))} />
        <Text style={styles.weekTitle} accessibilityRole="header">
          {`${formatDayMonth(days[0], language)} – ${formatDayMonth(days[6], language)}`}
        </Text>
        <IconButton icon="chevron-forward" label={t("ownNextWeek")} onPress={() => setSelected(addDays(selected, 7))} />
      </View>

      <View style={styles.days} accessibilityRole="tablist">
        {days.map((day) => {
          const active = isSameDay(day, selected);
          const isToday = isSameDay(day, today);
          const count = week.filter((lesson) => isSameDay(new Date(lesson.starts_at), day)).length;
          return (
            <Pressable
              key={day.toISOString()}
              onPress={() => setSelected(day)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${formatLongDate(day, language)}, ${t("ownLessonsCount", { count })}`}
              style={[styles.day, active && styles.dayOn]}
            >
              <Text style={[styles.dayName, active && styles.dayTextOn]}>{formatWeekdayShort(day, language)}</Text>
              <Text style={[styles.dayNum, active && styles.dayTextOn, isToday && !active && { color: colors.blue }]}>
                {day.getDate()}
              </Text>
              <View style={[styles.dayDot, { opacity: count ? 1 : 0 }, active && { backgroundColor: colors.onPrimary }]} />
            </Pressable>
          );
        })}
      </View>

      <View style={styles.dayHead}>
        <Text style={styles.dayTitle}>{formatLongDate(selected, language)}</Text>
        {!isSameDay(selected, today) ? (
          <Pressable onPress={() => setSelected(today)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.todayLink}>{t("today")}</Text>
          </Pressable>
        ) : null}
      </View>

      <QueryState
        query={lessons}
        skeletons={3}
        height={88}
        empty={!dayLessons.length}
        emptyIcon="cafe-outline"
        emptyTitle={t("ownNoLessonsDay")}
        emptyBody={t("ownNoLessonsDayHint")}
      >
        <View style={styles.list}>
          {dayLessons.map((lesson) => {
            const status = statusPill(t, "lesson", lesson.status);
            const cancelled = lesson.status === "cancelled";
            return (
              <Card key={lesson.id} style={styles.lesson}>
                <View style={styles.time}>
                  <Text style={[styles.timeStart, cancelled && styles.struck]}>{formatClock(new Date(lesson.starts_at))}</Text>
                  <Text style={styles.timeEnd}>{formatClock(new Date(lesson.ends_at))}</Text>
                </View>
                <View style={[styles.bar, { backgroundColor: cancelled ? colors.red : colors.blue }]} />
                <View style={styles.flex}>
                  <Text style={styles.group} numberOfLines={1}>
                    {lesson.group_name || t("lessonFallback")}
                  </Text>
                  {lesson.topic ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {lesson.topic}
                    </Text>
                  ) : null}
                  <Text style={styles.meta} numberOfLines={1}>
                    {[lesson.teacher_name, lesson.room_name].filter(Boolean).join(" · ")}
                  </Text>
                  <Pill label={status.label} tone={status.tone} />
                </View>
              </Card>
            );
          })}
        </View>
      </QueryState>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0, gap: 2 },
  weekHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  weekTitle: { ...type.h3, flex: 1, textAlign: "center", color: c.textPrimary },
  days: { flexDirection: "row", gap: space[1] },
  day: {
    flex: 1,
    alignItems: "center",
    gap: 2,
    minHeight: 64,
    paddingVertical: space[2],
    borderRadius: radius.l,
    backgroundColor: c.surface,
  },
  dayOn: { backgroundColor: c.accentSurface },
  dayName: { ...type.caption, fontSize: 11, color: c.textSecondary },
  dayNum: { ...type.h3, color: c.textPrimary },
  dayTextOn: { color: c.onPrimary },
  dayDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: c.blue },
  dayHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dayTitle: { ...type.h3, color: c.textPrimary },
  todayLink: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.secondary },
  list: { gap: space[3] },
  lesson: { flexDirection: "row", gap: space[3], alignItems: "stretch" },
  time: { width: 52, gap: 2 },
  timeStart: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  timeEnd: { ...type.caption, color: c.textSecondary },
  struck: { textDecorationLine: "line-through", color: c.textSecondary },
  bar: { width: 3, borderRadius: 2 },
  group: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  meta: { ...type.bodySmall, color: c.textSecondary },
});
