// 3.1 «Урок · старт» (Figma): navy lesson card before the class begins —
// topic, a timer chip, who is expected, the lesson's homework, one «Начать урок».
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { FadeIn, LiveDot, PopIn, PressableScale } from "../../components/motion";
import { formatClock, formatDayMonth, isSameDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { tooEarlyToMark } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export default function LessonStartScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view } = useTeacher();
  const id = route.params?.id;
  const [lesson, setLesson] = useState(() => view?.lessons.find((l) => l.id === id) || null);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    if (lesson) return;
    api
      .get(`/lessons/${id}`)
      .then((l) => setLesson({ ...l, startsAt: new Date(l.starts_at), endsAt: new Date(l.ends_at), expected: view?.roster(l.group).length || 0, marked: 0 }))
      .catch(() => navigation.goBack());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // The timer chip ticks once a minute.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  if (!lesson) return <View style={styles.safe} />;

  const students = view ? view.roster(lesson.group) : [];
  const homework = (view?.homeworks || []).find((h) => h.lesson === lesson.id);
  const live = lesson.startsAt <= now && lesson.endsAt >= now;
  const past = lesson.endsAt < now;
  const mins = Math.round((lesson.startsAt - now) / 60000);
  const timer = live
    ? t("t_goingMin", { count: Math.max(1, Math.round((now - lesson.startsAt) / 60000)) })
    : past
      ? t("t_lessonOver")
      : isSameDay(lesson.startsAt, now)
        ? mins < 60
          ? t("t_inMinutes", { count: Math.max(1, mins) })
          : t("t_todayAt", { time: formatClock(lesson.startsAt) })
        : formatDayMonth(lesson.startsAt, language);
  const duration = Math.round((lesson.endsAt - lesson.startsAt) / 60000);
  const early = tooEarlyToMark(lesson.startsAt, now);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable hitSlop={6} onPress={() => navigation.goBack()} style={styles.close} accessibilityRole="button" accessibilityLabel={t("close")}>
          <Ionicons name="close" size={22} color="#FFFFFF" />
        </Pressable>
        <View style={styles.flex} />
        <View style={[styles.timer, live && { backgroundColor: colors.teal }]}>
          {live ? <LiveDot /> : <Ionicons name="time-outline" size={14} color="#FFFFFF" />}
          <Text style={styles.timerText}>{timer}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <FadeIn>
          <Text style={styles.kicker}>{[lesson.group_name, lesson.course_name].filter(Boolean).join(" · ")}</Text>
          <Text style={styles.topic}>{lesson.topic || t("t_noTopic")}</Text>
          <Text style={styles.meta}>
            {[
              `${formatClock(lesson.startsAt)}–${formatClock(lesson.endsAt)}`,
              t("t_minutesShort", { n: duration }),
              lesson.room_name ? t("t_room", { room: lesson.room_name }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </FadeIn>

        <FadeIn delay={120} style={styles.tiles}>
          <PressableScale
            style={styles.tile}
            onPress={() => navigation.navigate("TeacherLesson", { id: lesson.id })}
            accessibilityRole="button"
          >
            <Ionicons name="people-outline" size={22} color="#2BC4B0" />
            <Text style={styles.tileTitle}>{t("t_attendance")}</Text>
            <Text style={styles.tileSub}>
              {lesson.marked ? t("t_marked", { n: lesson.marked, total: lesson.expected }) : t("t_studentsCount", { count: lesson.expected })}
            </Text>
          </PressableScale>
          <PressableScale
            style={styles.tile}
            onPress={() =>
              homework
                ? navigation.navigate("TeacherHomework", { id: homework.id })
                : navigation.navigate("NewHomework", { group: lesson.group, lesson: lesson.id })
            }
            accessibilityRole="button"
          >
            <Ionicons name="document-text-outline" size={22} color="#2BC4B0" />
            <Text style={styles.tileTitle}>{t("t_task")}</Text>
            <Text style={styles.tileSub} numberOfLines={2}>
              {homework ? homework.title : t("t_giveHomework")}
            </Text>
          </PressableScale>
        </FadeIn>

        {students.length ? (
          <FadeIn delay={220} style={styles.card}>
            <Text style={styles.cardTitle}>{t("t_whoComes")}</Text>
            <View style={styles.avatars}>
              {students.slice(0, 10).map((s, i) => (
                <PopIn key={s.id} delay={300 + i * 45} style={styles.person}>
                  <Avatar name={s.full_name} size={40} color="#26388F" />
                  <Text style={styles.personName} numberOfLines={1}>
                    {s.full_name.split(" ")[0]}
                  </Text>
                </PopIn>
              ))}
              {students.length > 10 ? (
                <View style={styles.person}>
                  <View style={styles.more}>
                    <Text style={styles.moreText}>+{students.length - 10}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>

      <FadeIn delay={200} style={styles.footer}>
        {early ? <Text style={styles.early}>{t("t_markOpensAt", { time: formatClock(new Date(lesson.startsAt - 30 * 60000)) })}</Text> : null}
        <PrimaryButton
          tone="teal"
          disabled={early}
          icon={lesson.marked ? "create-outline" : "play"}
          title={lesson.marked ? t("t_editAttendance") : t("t_startLesson")}
          onPress={() => navigation.navigate("TeacherLesson", { id: lesson.id })}
        />
      </FadeIn>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.navy },
  header: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingTop: space[3] },
  close: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  timerText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  content: { ...COLUMN, padding: space[5], gap: space[4] },
  kicker: { fontSize: 12, letterSpacing: 0.8, fontFamily: "Inter_700Bold", color: "#2BC4B0", textTransform: "uppercase" },
  topic: { ...type.h1, color: "#FFFFFF", marginTop: space[2] },
  meta: { ...type.bodySmall, color: "rgba(255,255,255,0.7)", marginTop: space[2] },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, gap: 4, padding: space[4], borderRadius: radius.l, backgroundColor: "rgba(255,255,255,0.08)" },
  tileTitle: { ...type.body, fontFamily: "Inter_700Bold", color: "#FFFFFF", marginTop: space[1] },
  tileSub: { ...type.caption, color: "rgba(255,255,255,0.7)" },
  card: { gap: space[3], padding: space[4], borderRadius: radius.l, backgroundColor: "rgba(255,255,255,0.06)" },
  cardTitle: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: "rgba(255,255,255,0.8)" },
  avatars: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  person: { width: 52, alignItems: "center", gap: 4 },
  personName: { fontSize: 11, fontFamily: "Inter_500Medium", color: "rgba(255,255,255,0.75)" },
  more: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  moreText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  footer: { paddingHorizontal: space[5], paddingBottom: space[3], gap: space[2] },
  early: { ...type.caption, color: "rgba(255,255,255,0.7)", textAlign: "center" },
});
