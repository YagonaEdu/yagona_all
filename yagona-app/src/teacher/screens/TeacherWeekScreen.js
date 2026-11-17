// 2.4 «Расписание недели» (Figma): a day strip with dots, the chosen day's
// lessons and the week's load. Other weeks are read from /lessons.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { CountText, GrowBar, LiveDot, PressableScale, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth, formatLongDate, startOfWeekMonday } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader, WeekStrip } from "../components";
import { addDays, getAll, isSameDay } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

// Today when coming back to this week, otherwise that week's Monday.
function weekDay(monday) {
  const today = new Date();
  return isSameDay(startOfWeekMonday(today), monday) ? today : monday;
}

export default function TeacherWeekScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const now = new Date();
  const [day, setDay] = useState(() => (route.params?.day ? new Date(route.params.day) : now));
  const monday = startOfWeekMonday(day);
  const mondayKey = monday.toDateString();
  const [other, setOther] = useState({});

  // The cabinet already holds this week's lessons; any other week is fetched.
  const known = !!view && isSameDay(monday, startOfWeekMonday(now));

  useEffect(() => {
    if (known || other[mondayKey] || !view) return;
    const from = monday.toISOString();
    const to = addDays(monday, 7).toISOString();
    getAll(`/lessons?starts_at_from=${encodeURIComponent(from)}&starts_at_to=${encodeURIComponent(to)}&ordering=starts_at`)
      .then((rows) =>
        setOther((prev) => ({
          ...prev,
          [mondayKey]: rows
            .filter((l) => l.status !== "cancelled")
            .map((l) => ({
              ...l,
              startsAt: new Date(l.starts_at),
              endsAt: new Date(l.ends_at),
              expected: view.roster(l.group).length || view.groupsById[l.group]?.active_students || 0,
            })),
        })),
      )
      .catch(() => setOther((prev) => ({ ...prev, [mondayKey]: [] })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, mondayKey, view]);

  const weekLessons = known
    ? view.lessons.filter((l) => l.startsAt >= monday && l.startsAt < addDays(monday, 7))
    : other[mondayKey] || null;
  const dayLessons = (weekLessons || []).filter((l) => isSameDay(l.startsAt, day));

  // On another week, jump from an empty Monday to the first day that has lessons.
  const [jumped, setJumped] = useState(null);
  useEffect(() => {
    if (!weekLessons?.length || jumped === mondayKey || isSameDay(monday, startOfWeekMonday(now))) return;
    setJumped(mondayKey);
    if (!dayLessons.length) setDay(weekLessons[0].startsAt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekLessons, mondayKey]);

  const load = useMemo(() => {
    if (!weekLessons) return null;
    const minutes = weekLessons.reduce((sum, l) => sum + Math.max(0, (l.endsAt - l.startsAt) / 60000), 0);
    const perDay = Array.from({ length: 7 }, (_, i) =>
      weekLessons.filter((l) => isSameDay(l.startsAt, addDays(monday, i))).reduce((sum, l) => sum + (l.endsAt - l.startsAt) / 60000, 0),
    );
    return {
      lessons: weekLessons.length,
      hours: Math.round((minutes / 60) * 10) / 10,
      groups: new Set(weekLessons.map((l) => l.group)).size,
      perDay,
      peak: Math.max(60, ...perDay),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekLessons, mondayKey]);

  const range = `${formatDayMonth(monday, language)} – ${formatDayMonth(addDays(monday, 6), language)}`;

  const onRefresh = refresh;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={t("t_weekSchedule")}
        sub={range}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.arrows}>
            <IconButton icon="chevron-back" label={t("t_prevWeek")} onPress={() => setDay(weekDay(addDays(monday, -7)))} />
            <IconButton icon="chevron-forward" label={t("t_nextWeek")} onPress={() => setDay(weekDay(addDays(monday, 7)))} />
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        <WeekStrip
          monday={monday}
          selected={day}
          onSelect={setDay}
          countOf={(d) => (weekLessons || []).filter((l) => isSameDay(l.startsAt, d)).length}
        />
        <Caption title={formatLongDate(day, language)} />
        {!weekLessons ? <Skeleton height={120} /> : null}
        {weekLessons && !dayLessons.length ? <EmptyState icon="cafe-outline" title={t("t_freeDay")} /> : null}
        <Stagger key={day.toDateString()} gap={space[2]}>
          {dayLessons.map((l) => {
            const live = l.startsAt <= now && l.endsAt >= now;
            const past = l.endsAt < now;
            return (
              <PressableScale
                key={l.id}
                scaleTo={0.98}
                onPress={() => navigation.navigate(past ? "TeacherLesson" : "LessonStart", { id: l.id })}
                style={[styles.lesson, live && styles.lessonLive]}
                accessibilityRole="button"
                accessibilityLabel={l.group_name}
              >
                <View style={[styles.stripe, { backgroundColor: live ? colors.teal : past ? colors.track : colors.blue }]} />
                <View style={styles.timeBox}>
                  <Text style={styles.time}>{formatClock(l.startsAt)}</Text>
                  <Text style={styles.sub}>{formatClock(l.endsAt)}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>
                    {[l.group_name, l.course_name].filter(Boolean).join(" · ")}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {[l.topic, l.room_name ? t("t_room", { room: l.room_name }) : null, t("t_studentsCount", { count: l.expected })]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                {live ? (
                  <View style={styles.liveRow}>
                    <LiveDot color={colors.teal} />
                    <Text style={styles.liveText}>{t("t_liveNow")}</Text>
                  </View>
                ) : l.needsAttendance ? (
                  <Pill label={t("t_markShort")} tone="red" />
                ) : (
                  <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                )}
              </PressableScale>
            );
          })}
        </Stagger>

        {load ? (
          <Card style={styles.load}>
            <Text style={styles.loadTitle}>{t("t_weekLoad")}</Text>
            <View style={styles.loadNums}>
              <Num value={load.lessons} label={t("t_lessonsWord", { count: load.lessons }).replace(/^\d+\s*/, "")} />
              <Num value={load.hours} label={t("t_hoursShort")} />
              <Num value={load.groups} label={t("t_groupsCount", { count: load.groups }).replace(/^\d+\s*/, "")} />
            </View>
            <View style={styles.bars}>
              {load.perDay.map((m, i) => {
                const d = addDays(monday, i);
                return (
                  <View key={i} style={styles.barCol}>
                    <View style={styles.barTrack}>
                      <GrowBar
                        key={mondayKey}
                        pct={(m / load.peak) * 100}
                        delay={i * 50}
                        color={isSameDay(d, day) ? colors.teal : colors.softTeal}
                        style={styles.bar}
                      />
                    </View>
                    <Text style={styles.barLabel}>{d.getDate()}</Text>
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Num({ value, label }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.flex}>
      <CountText value={value} style={styles.num} />
      <Text style={styles.sub} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  arrows: { flexDirection: "row", gap: space[1] },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  lesson: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    paddingLeft: space[4],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  lessonLive: { borderColor: c.teal },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveText: { ...type.caption, fontFamily: "Inter_700Bold", color: c.teal },
  stripe: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  timeBox: { width: 58 },
  time: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  title: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  load: { gap: space[3] },
  loadTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  loadNums: { flexDirection: "row", gap: space[2] },
  num: { ...type.h2, color: c.textPrimary },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: space[2], height: 80 },
  barCol: { flex: 1, alignItems: "center", gap: 4, height: "100%" },
  barTrack: { flex: 1, width: "100%", justifyContent: "flex-end", borderRadius: 6, backgroundColor: c.track, overflow: "hidden" },
  bar: { width: "100%", borderRadius: 6 },
  barLabel: { fontSize: 11, fontFamily: "Inter_500Medium", color: c.textSecondary },
});
