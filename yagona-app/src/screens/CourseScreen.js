import { Ionicons } from "@expo/vector-icons";
import { Text, View } from "react-native";
import { Avatar, Card, EmptyState, ListRow, Pill, ProgressBar, Screen, SectionTitle } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatClock, formatDayMonth } from "../home/formatters";
import { myLessons } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../theme";

export default function CourseScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { courses, assignments } = useStudy();
  const { sources } = useStudentHome();
  const course = courses.find((item) => item.id === route.params?.id);

  if (!course) {
    return (
      <Screen title={t("course")} onBack={navigation.goBack}>
        <EmptyState icon="school-outline" title={t("noCourses")} />
      </Screen>
    );
  }

  const now = new Date();
  const lessons = myLessons(sources).filter((lesson) => lesson.groupId === course.id);
  const past = lessons.filter((lesson) => lesson.endsAt <= now).reverse().slice(0, 6);
  const shortName = course.name.split(" ")[0];
  const tasks = assignments.filter((item) => course.name.startsWith(item.courseName) || item.courseName.startsWith(shortName));

  return (
    <Screen title={course.name} onBack={navigation.goBack}>
      <Card style={styles.head}>
        <View style={styles.row}>
          <Avatar name={course.teacherName || course.name} size={44} color={colors.accentSurface} />
          <View style={styles.flex}>
            <Text style={styles.teacher}>{course.teacherName || t("teacherUnknown")}</Text>
            <Text style={styles.sub}>{[course.groupName, course.days].filter(Boolean).join(" · ")}</Text>
          </View>
        </View>
        <View style={styles.row}>
          <Text style={[styles.sub, styles.flex]}>{t("courseProgress")}</Text>
          <Text style={styles.pct}>{Math.round(course.progress * 100)}%</Text>
        </View>
        <ProgressBar value={course.progress} color={colors[course.color] || colors.blue} />
      </Card>

      {course.modules.length ? (
        <>
          <SectionTitle title={t("program")} />
          <Card>
            {course.modules.map((module, index) => (
              <View key={module.title} style={[styles.module, index < course.modules.length - 1 && styles.moduleGap]}>
                <View
                  style={[
                    styles.moduleDot,
                    module.done && { backgroundColor: colors.teal, borderColor: colors.teal },
                    module.current && { borderColor: colors.blue },
                  ]}
                >
                  {module.done ? <Ionicons name="checkmark" size={14} color={colors.onPrimary} /> : null}
                </View>
                <Text style={[styles.moduleText, module.current && styles.moduleCurrent]}>{module.title}</Text>
                {module.current ? <Pill label={t("nowStudying")} tone="blue" /> : null}
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {tasks.length ? (
        <>
          <SectionTitle title={t("assignments")} />
          <Card>
            {tasks.map((item, index) => (
              <ListRow
                key={item.id}
                icon={item.icon}
                title={item.title}
                subtitle={item.topic}
                onPress={() => navigation.navigate("Assignment", { id: item.id })}
                last={index === tasks.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      {past.length ? (
        <>
          <SectionTitle title={t("pastLessons")} />
          <Card>
            {past.map((lesson, index) => (
              <ListRow
                key={lesson.id}
                icon={lesson.attendance === "absent" ? "close-circle-outline" : "checkmark-circle-outline"}
                tone={lesson.attendance === "absent" ? "red" : "teal"}
                title={lesson.topic || formatDayMonth(lesson.startsAt, language)}
                subtitle={`${formatDayMonth(lesson.startsAt, language)} · ${formatClock(lesson.startsAt)}`}
                onPress={() => navigation.navigate("Lesson", { id: lesson.id })}
                last={index === past.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  head: { gap: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  teacher: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  pct: { ...type.h3, color: c.textPrimary },
  module: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 36 },
  moduleGap: { marginBottom: space[2] },
  moduleDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  moduleText: { ...type.bodySmall, flex: 1, color: c.textSecondary, fontFamily: "Inter_500Medium" },
  moduleCurrent: { color: c.textPrimary, fontFamily: "Inter_700Bold" },
});
