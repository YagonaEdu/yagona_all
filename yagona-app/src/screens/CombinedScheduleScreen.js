import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { getOptionalList } from "../api";
import { centerColor } from "../components/CentersSheet";
import { Card, EmptyState, Notice, Pill, Screen, Skeleton } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatClock, formatLongDate, isSameDay, startOfDay } from "../home/formatters";
import { myLessons } from "../home/lessons";
import { matchStudent } from "../home/matchStudent";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

const DAYS_AHEAD = 7;

// Loads the student's lessons from one center by sending that center's id in
// X-Tenant-ID, without switching the active center.
async function loadCenterLessons(membership, user) {
  const options = { tenantId: membership.tenant_id };
  const query = user?.phone || user?.email || "";
  const students = await getOptionalList(
    `/students?page_size=100${query ? `&search=${encodeURIComponent(query)}` : ""}`,
    options,
  );
  const student = matchStudent(students.items, user);
  if (!student) return [];
  const [enrollments, groups, courses, rooms, staff, lessons] = await Promise.all([
    getOptionalList(`/enrollments?student=${student.id}&page_size=100`, options),
    getOptionalList("/groups?page_size=100", options),
    getOptionalList("/courses?page_size=100", options),
    getOptionalList("/rooms?page_size=100", options),
    getOptionalList("/staff?page_size=100", options),
    getOptionalList("/lessons?page_size=200&ordering=starts_at", options),
  ]);
  return myLessons({
    enrollments: enrollments.items,
    groups: groups.items,
    courses: courses.items,
    rooms: rooms.items,
    staff: staff.items,
    lessons: lessons.items,
  }).map((lesson) => ({ ...lesson, centerId: membership.tenant_id, centerName: membership.tenant_name }));
}

export default function CombinedScheduleScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { memberships, sources } = useStudentHome();
  const [lessons, setLessons] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const user = sources?.user;
    const from = startOfDay(new Date());
    const to = new Date(from);
    to.setDate(from.getDate() + DAYS_AHEAD);
    Promise.all(memberships.map((item) => loadCenterLessons(item, user).catch(() => [])))
      .then((lists) => {
        if (cancelled) return;
        setLessons(
          lists
            .flat()
            .filter((lesson) => !lesson.cancelled && lesson.startsAt >= from && lesson.startsAt < to)
            .sort((a, b) => a.startsAt - b.startsAt),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [memberships, sources]);

  const colorOf = (centerId) =>
    centerColor(colors, Math.max(0, memberships.findIndex((item) => item.tenant_id === centerId)));

  const days = [];
  (lessons || []).forEach((lesson) => {
    const last = days[days.length - 1];
    if (last && isSameDay(last.date, lesson.startsAt)) last.items.push(lesson);
    else days.push({ date: startOfDay(lesson.startsAt), items: [lesson] });
  });
  const conflicts = new Set();
  (lessons || []).forEach((a, i) =>
    (lessons || []).slice(i + 1).forEach((b) => {
      if (a.centerId !== b.centerId && a.startsAt < b.endsAt && b.startsAt < a.endsAt) {
        conflicts.add(`${a.centerId}-${a.id}`);
        conflicts.add(`${b.centerId}-${b.id}`);
      }
    }),
  );

  return (
    <Screen title={t("combinedSchedule")} onBack={navigation.goBack}>
      <View style={styles.legend}>
        {memberships.map((item) => (
          <View key={item.tenant_id} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colorOf(item.tenant_id) }]} />
            <Text style={styles.legendText}>{item.tenant_name}</Text>
          </View>
        ))}
      </View>
      {conflicts.size ? <Notice>{t("scheduleConflict")}</Notice> : null}
      {lessons === null ? <Skeleton height={140} /> : null}
      {lessons && !lessons.length ? <EmptyState icon="calendar-outline" title={t("noClassesWeek")} /> : null}
      {days.map((day) => (
        <View key={day.date.toISOString()} style={styles.day}>
          <Text style={styles.dayTitle}>{formatLongDate(day.date, language).toUpperCase()}</Text>
          {day.items.map((lesson) => (
            <Card key={`${lesson.centerId}-${lesson.id}`} style={[styles.row, conflicts.has(`${lesson.centerId}-${lesson.id}`) && styles.conflict]}>
              <View style={[styles.bar, { backgroundColor: colorOf(lesson.centerId) }]} />
              <View style={styles.time}>
                <Text style={styles.start}>{formatClock(lesson.startsAt)}</Text>
                <Text style={styles.end}>{formatClock(lesson.endsAt)}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {lesson.courseName}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {[lesson.centerName, lesson.roomName].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {conflicts.has(`${lesson.centerId}-${lesson.id}`) ? (
                <Ionicons name="warning" size={18} color={colors.red} />
              ) : (
                <Pill label={lesson.groupName} tone="gray" dot={false} />
              )}
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  day: { gap: space[2] },
  dayTitle: { fontSize: 12, letterSpacing: 0.8, fontFamily: "Inter_700Bold", color: c.textSecondary },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingLeft: space[3] },
  conflict: { borderWidth: 1.5, borderColor: c.red },
  bar: { width: 4, alignSelf: "stretch", borderRadius: 2 },
  time: { width: 46 },
  start: { fontSize: 15, fontFamily: "Inter_700Bold", color: c.textPrimary },
  end: { fontSize: 12, fontFamily: "Inter_400Regular", color: c.textSecondary },
  name: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  meta: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  radius: { borderRadius: radius.l },
});
