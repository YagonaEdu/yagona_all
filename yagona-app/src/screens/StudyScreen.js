import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  Avatar,
  Card,
  Chips,
  DemoNote,
  EmptyState,
  IconTile,
  Pill,
  ProgressBar,
  Screen,
  Segmented,
  Skeleton,
} from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { formatClock, formatDayMonth, isSameDay } from "../home/formatters";
import { dueLabel } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

export const ASSIGNMENT_STATUS = {
  new: { label: "statusNew", tone: "blue" },
  review: { label: "statusReview", tone: "gray" },
  rework: { label: "statusRework", tone: "amber" },
  graded: { label: "statusGraded", tone: "teal" },
};

// «Английский · 4 шага · ~25 мин» for a mission, otherwise course · topic.
export function assignmentSubtitle(item, t) {
  const m = item.mission;
  if (m && (item.status === "new" || item.status === "rework")) {
    const meta = m.fixes
      ? t("missionFixes", { count: m.fixes, min: m.minutes })
      : t("missionMeta", { count: m.steps.length, min: m.minutes });
    return [item.courseName, meta].filter(Boolean).join(" · ");
  }
  return [item.courseName, item.topic].filter(Boolean).join(" · ");
}

export const MATERIAL_ICONS = {
  pdf: ["document-text-outline", "red"],
  file: ["document-outline", "blue"],
  video: ["play-circle-outline", "teal"],
  link: ["link-outline", "blue"],
  text: ["reader-outline", "amber"],
};

export default function StudyScreen({ navigation, route }) {
  const { t } = useLanguage();
  const study = useStudy();
  const [section, setSection] = useState(route.params?.section || "assignments");

  useEffect(() => {
    if (route.params?.section) {
      setSection(route.params.section);
      // Clear it, so «Все» on Home works again the next time too.
      navigation.setParams({ section: undefined });
    }
  }, [route.params?.section, navigation]);

  return (
    <Screen title={t("study")} refreshing={false} onRefresh={study.reload}>
      <Segmented
        value={section}
        onChange={setSection}
        options={[
          // Assignments first: what students open the tab for most.
          { value: "assignments", label: t("assignments") },
          { value: "courses", label: t("courses") },
          { value: "materials", label: t("materials") },
        ]}
      />
      {study.loading ? <Skeleton height={160} /> : null}
      {!study.loading && section === "courses" ? <Courses navigation={navigation} /> : null}
      {!study.loading && section === "assignments" ? <Assignments navigation={navigation} /> : null}
      {!study.loading && section === "materials" ? <Materials navigation={navigation} /> : null}
    </Screen>
  );
}

function nextLessonText(date, t) {
  if (!date) return t("noUpcomingLessons");
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (isSameDay(date, now)) return t("nextLessonToday", { time: formatClock(date) });
  if (isSameDay(date, tomorrow)) return t("nextLessonTomorrow", { time: formatClock(date) });
  return t("nextLessonOn", { date: formatDayMonth(date), time: formatClock(date) });
}

function Courses({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { courses, coursesDemo } = useStudy();
  if (!courses.length) return <EmptyState icon="school-outline" title={t("noCourses")} body={t("noCoursesHint")} />;
  return (
    <>
      {coursesDemo ? <DemoNote /> : null}
      {courses.map((course) => {
        return (
          <Card
            key={course.id}
            onPress={() => navigation.navigate("Course", { id: course.id })}
            accessibilityLabel={course.name}
            style={styles.course}
          >
            <View style={styles.courseHead}>
              <Text style={styles.courseName} numberOfLines={1}>
                {course.name}
              </Text>
              <Text style={styles.courseMeta} numberOfLines={1}>
                {[course.groupName, course.days].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <View style={styles.courseBody}>
              <View style={styles.courseRow}>
                <Avatar name={course.teacherName || course.name} size={32} color={colors.accentSurface} />
                <Text style={styles.teacher} numberOfLines={1}>
                  {course.teacherName || t("teacherUnknown")}
                </Text>
                <Pill label={`${Math.round(course.progress * 100)}%`} tone="blue" />
              </View>
              <ProgressBar value={course.progress} color={colors.blue} />
              <View style={styles.courseRow}>
                <Ionicons name="time-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.next}>{nextLessonText(course.nextLesson, t)}</Text>
              </View>
            </View>
          </Card>
        );
      })}
    </>
  );
}

function Assignments({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { assignments, assignmentsDemo } = useStudy();
  const [filter, setFilter] = useState("new");
  const now = new Date();
  const count = (status) => assignments.filter((item) => item.status === status).length;
  // Open work is sorted by deadline, nearest (and overdue) first.
  const list = assignments
    .filter((item) => item.status === filter)
    .sort((a, b) =>
      filter === "new" || filter === "rework"
        ? (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity)
        : 0,
    );

  return (
    <>
      <Chips
        value={filter}
        onChange={setFilter}
        options={Object.entries(ASSIGNMENT_STATUS).map(([value, meta]) => ({
          value,
          label: t(meta.label),
          count: count(value),
        }))}
      />
      {assignmentsDemo ? <DemoNote /> : null}
      {!list.length ? <EmptyState icon="checkmark-done-outline" title={t("noAssignments")} /> : null}
      {list.map((item) => {
        const due = dueLabel(item.dueAt, now, t, language);
        let when = due.label;
        const late = (item.status === "new" || item.status === "rework") && Boolean(item.dueAt && item.dueAt < now);
        if (item.status === "review" && item.submittedAt) when = t("submittedOn", { date: formatDayMonth(item.submittedAt, language) });
        if (item.status === "graded" && item.score != null) when = t("scoreOf", { score: item.score, max: item.maxScore || 100 });
        return (
          <Card
            key={item.id}
            onPress={() => navigation.navigate("Assignment", { id: item.id })}
            accessibilityLabel={item.title}
            style={styles.task}
          >
            <View style={styles.taskTop}>
              <IconTile icon={item.icon} tone={late ? "red" : item.status === "graded" ? "teal" : "gray"} />
              <View style={styles.flex}>
                <Text style={styles.taskTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.taskSub} numberOfLines={1}>
                  {assignmentSubtitle(item, t)}
                </Text>
              </View>
            </View>
            {/* The chip above already says the status, so the card shows only
                what differs: the deadline (red once it has passed). */}
            <View style={styles.taskBottom}>
              <View style={styles.when}>
                <Ionicons name={late ? "alert-circle-outline" : "time-outline"} size={15} style={late ? styles.lateText : styles.whenIcon} />
                <Text style={[styles.whenText, late && styles.lateText]}>{when}</Text>
              </View>
            </View>
          </Card>
        );
      })}
    </>
  );
}

function Materials({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { materials, materialsDemo } = useStudy();
  if (!materials.length) return <EmptyState icon="folder-open-outline" title={t("noMaterials")} />;
  return (
    <>
      {materialsDemo ? <DemoNote /> : null}
      <Card>
        {materials.map((item, index) => {
          const [icon, tone] = MATERIAL_ICONS[item.type] || MATERIAL_ICONS.file;
          return (
            <Pressable
              key={item.id}
              onPress={() => navigation.navigate("Material", { id: item.id })}
              accessibilityRole="button"
              style={({ pressed }) => [styles.material, index < materials.length - 1 && styles.materialGap, pressed && styles.pressed]}
            >
              <IconTile icon={icon} tone={tone} size={44} />
              <View style={styles.flex}>
                <Text style={styles.taskTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.taskSub} numberOfLines={1}>
                  {[item.courseName, item.meta].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} style={styles.whenIcon} />
            </Pressable>
          );
        })}
      </Card>
    </>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  course: { padding: 0, overflow: "hidden" },
  courseHead: { paddingHorizontal: space[4], paddingVertical: space[4], backgroundColor: c.brandSurface },
  courseName: { ...type.h2, color: "#FFFFFF" },
  courseMeta: { fontSize: 13, fontFamily: "Inter_500Medium", color: "rgba(255,255,255,0.9)", marginTop: 2 },
  courseBody: { padding: space[4], gap: space[3] },
  courseRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  teacher: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  next: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  task: { gap: space[3] },
  taskTop: { flexDirection: "row", alignItems: "center", gap: space[3] },
  taskTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  taskSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary, marginTop: 2 },
  taskBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  when: { flexDirection: "row", alignItems: "center", gap: 6 },
  whenIcon: { color: c.textSecondary },
  whenText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  lateText: { color: c.red },
  score: { ...type.h2, color: c.teal },
  material: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 52 },
  materialGap: { paddingBottom: space[3], marginBottom: space[3], borderBottomWidth: 1, borderBottomColor: c.border },
  courseRadius: { borderRadius: radius.xl },
});
