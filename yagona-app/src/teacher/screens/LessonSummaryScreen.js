// 3.5 «Итог урока» (Figma): shown after the attendance is saved — how long
// the lesson was, who came, who was late, the homework and who was absent.
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Card, ListRow } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { Confetti, CountText, PopIn, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption } from "../components";
import { CAME } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export default function LessonSummaryScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view } = useTeacher();
  const id = route.params?.id;
  const marks = route.params?.marks || {};
  const lesson = view?.lessons.find((l) => l.id === id) || route.params?.lesson;
  const startsAt = new Date(lesson?.starts_at || Date.now());
  const endsAt = new Date(lesson?.ends_at || Date.now());
  const students = lesson && view ? view.roster(lesson.group) : [];
  const total = students.length || Object.keys(marks).length;
  const came = Object.values(marks).filter((s) => CAME.includes(s)).length;
  const late = Object.values(marks).filter((s) => s === "late").length;
  const absent = students.filter((s) => marks[s.id] === "absent");
  const homework = (view?.homeworks || []).find((h) => h.lesson === id);
  const minutes = Math.max(0, Math.round((endsAt - startsAt) / 60000));

  const done = () => {
    const routes = navigation.getState().routes;
    const prev = routes[routes.length - 2];
    navigation.pop(prev?.name === "LessonStart" ? 2 : 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <PopIn style={styles.hero}>
          <PopIn delay={250} style={styles.check}>
            <Ionicons name="checkmark" size={30} color="#FFFFFF" />
          </PopIn>
          <Text style={styles.heroTitle}>{t("t_lessonDone")}</Text>
          <Text style={styles.heroSub}>
            {[lesson?.group_name, `${formatDayMonth(startsAt, language)} · ${formatClock(startsAt)}–${formatClock(endsAt)}`]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </PopIn>

        <Stagger gap={space[3]}>
          <View style={styles.tiles}>
            <Tile value={minutes} suffix={` ${t("t_minutesShort", { n: "" }).trim()}`} label={t("t_duration")} color={colors.textPrimary} />
            <Tile value={came} suffix={`/${total}`} label={t("t_came")} color={colors.teal} />
            <Tile value={late} label={t("t_lates")} color={colors.amber} />
          </View>

          <Caption title={t("t_homework")} />
          <Card style={styles.list}>
            {homework ? (
              <ListRow
                icon="document-text-outline"
                tone="blue"
                title={homework.title}
                subtitle={t("t_handedIn", { n: (homework.submitted_count || 0) + (homework.graded_count || 0), total: homework.total_students || 0 })}
                onPress={() => navigation.navigate("TeacherHomework", { id: homework.id })}
                last
              />
            ) : (
              <ListRow
                icon="add-circle-outline"
                tone="blue"
                title={t("t_giveHomework")}
                subtitle={t("t_giveHomeworkSub")}
                onPress={() => navigation.navigate("NewHomework", { group: lesson?.group, lesson: id })}
                last
              />
            )}
          </Card>

          {absent.length ? (
            <>
              <Caption title={`${t("t_absentList")} · ${absent.length}`} />
              <Card style={styles.list}>
                {absent.map((s, i) => {
                  const streak = view?.streaks.find((r) => r.student.id === s.id)?.streak || 0;
                  return (
                    <ListRowPerson
                      key={s.id}
                      name={s.full_name}
                      sub={streak >= 2 ? t("t_missedInRow", { count: streak }) : t("t_st_absent")}
                      last={i === absent.length - 1}
                      onPress={() => navigation.navigate("StudentCard", { id: s.id, group: lesson?.group })}
                    />
                  );
                })}
              </Card>
            </>
          ) : null}
        </Stagger>
      </ScrollView>
      <View style={styles.footer}>
        <PrimaryButton tone="teal" icon="checkmark" title={t("t_done")} onPress={done} />
      </View>
      <Confetti trigger={1} />
    </SafeAreaView>
  );
}

function Tile({ value, suffix, label, color }) {
  const styles = useStyles(makeStyles);
  return (
    <Card style={styles.tile}>
      <CountText value={value} suffix={suffix} style={[styles.tileValue, { color }]} />
      <Text style={styles.sub} numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

function ListRowPerson({ name, sub, onPress, last }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Card onPress={onPress} style={[styles.person, !last && styles.rowLine]} accessibilityLabel={name}>
      <Avatar name={name} size={36} />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[styles.sub, { color: colors.red }]}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, padding: space[5], gap: space[3], paddingBottom: space[8] },
  hero: { backgroundColor: c.navy, borderRadius: radius.xl, padding: space[5], alignItems: "center", gap: space[2] },
  check: { width: 56, height: 56, borderRadius: 28, backgroundColor: c.teal, alignItems: "center", justifyContent: "center" },
  heroTitle: { ...type.h1, color: "#FFFFFF", textAlign: "center" },
  heroSub: { ...type.bodySmall, color: "rgba(255,255,255,0.75)", textAlign: "center" },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  list: { padding: 0, overflow: "hidden" },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    borderRadius: 0,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    shadowOpacity: 0,
    elevation: 0,
    borderWidth: 0,
  },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  name: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3] },
});
