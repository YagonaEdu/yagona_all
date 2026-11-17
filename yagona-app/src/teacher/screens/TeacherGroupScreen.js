// 4.2 «Обзор группы» and 4.3 «Ученики группы» (Figma). Tabs: overview,
// students (attendance per student), homework of the group.
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, Card, EmptyState, IconButton, IconTile, ListRow, Pill, ProgressBar, Segmented, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { PressableScale, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption } from "../components";
import { attendancePct, getAll, isSameDay, scorePct } from "../data";
import { MAX_CONTENT, ProgressLink } from "../help";
import { courseProgress, scheduleLine } from "../schedule";
import { useTeacher } from "../TeacherProvider";

export default function TeacherGroupScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const id = route.params?.id;
  const group = view?.groupsById[id] || route.params?.group;
  const [tab, setTab] = useState(route.params?.tab || "overview");
  const [sent, setSent] = useState(null);
  const [newsReload, setNewsReload] = useState(0);
  const marks = useMemo(() => (view ? view.marks.filter((m) => m.group === id) : null), [view, id]);
  const graded = view?.graded || null;

  // 4.6 «Объявления группы»: my sent messages to this group, read again on every visit.
  useFocusEffect(
    useCallback(() => {
      if (tab !== "news") return undefined;
      let cancelled = false;
      getAll("/notifications/sent")
        .then((rows) => !cancelled && setSent(rows.filter((n) => n.group === id)))
        .catch(() => !cancelled && setSent([]));
      return () => {
        cancelled = true;
      };
    }, [tab, id, newsReload]),
  );

  const students = view ? view.roster(id) : [];
  const homeworks = (view?.homeworks || []).filter((h) => h.group === id);
  const now = new Date();
  const lessons = (view?.lessons || []).filter((l) => l.group === id);
  const upcoming = lessons.filter((l) => l.endsAt >= now).slice(0, 4);
  const lessonNow = lessons.find((l) => l.live) || lessons.find((l) => isSameDay(l.startsAt, now) && l.startsAt > now);

  const byStudent = useMemo(() => {
    const out = {};
    (marks || []).forEach((m) => {
      (out[m.student] = out[m.student] || []).push(m);
    });
    return out;
  }, [marks]);

  const groupPct = marks ? attendancePct(marks) : null;
  const avgScore = useMemo(() => {
    if (!graded) return null;
    const ids = new Set(homeworks.map((h) => h.id));
    return scorePct(graded.filter((s) => ids.has(s.homework)));
  }, [graded, homeworks]);
  const handInPct = useMemo(() => {
    const total = homeworks.reduce((sum, h) => sum + (h.total_students || 0), 0);
    if (!total) return null;
    const done = homeworks.reduce((sum, h) => sum + (h.submitted_count || 0) + (h.graded_count || 0), 0);
    return Math.round((done / total) * 100);
  }, [homeworks]);

  const progress = courseProgress(group);
  const line = scheduleLine(view?.rules, id, language);
  const next = view?.nextLessonOf(id);

  const onRefresh = () => {
    refresh();
    setNewsReload((n) => n + 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} label={t("back")} />
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={1}>
            {[group?.name, view?.courseName(group?.course)].filter(Boolean).join(" · ")}
          </Text>
          {line ? <Text style={styles.sub}>{line}</Text> : null}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: t("t_overview") },
            { value: "students", label: t("t_students") },
            { value: "homework", label: t("t_homework") },
            { value: "news", label: t("t_news") },
          ]}
        />

        {tab === "overview" ? (
          <Stagger gap={space[3]}>
            <View style={styles.hero}>
              <Text style={styles.heroKicker}>{t("t_courseProgram")}</Text>
              <Text style={styles.heroTitle}>
                {progress != null
                  ? t("t_coursePassed", { pct: Math.round(progress * 100) })
                  : t("t_studentsCount", { count: students.length })}
              </Text>
              {progress != null ? <ProgressBar value={progress} color={colors.teal} height={6} /> : null}
              <Text style={styles.heroSub} numberOfLines={2}>
                {next
                  ? t("t_nextLesson", { when: `${formatDayMonth(next.startsAt, language)}, ${formatClock(next.startsAt)}` })
                  : t("t_noNextLesson")}
                {next?.topic ? ` · ${next.topic}` : ""}
              </Text>
            </View>

            <View style={styles.tiles}>
              <Tile value={groupPct} label={t("t_attendanceLower")} color={colors.teal} loading={!marks} onPress={() => navigation.navigate("AttendanceStats", { group: id })} />
              <Tile value={avgScore} label={t("t_avgScore")} color={colors.textPrimary} loading={!graded} onPress={() => navigation.navigate("GroupPerformance", { group: id })} />
              <Tile value={handInPct} label={t("t_handInRate")} color={colors.blue} />
            </View>

            <ProgressLink onPress={() => navigation.navigate("StudentsProgress", { group: id })} />

            <View style={styles.actions}>
              {lessonNow ? (
                <Action icon="play" tone="blue" label={t("t_startLessonShort")} onPress={() => navigation.navigate("TeacherLesson", { id: lessonNow.id })} />
              ) : null}
              <Action icon="checkbox-outline" tone="blue" label={t("t_task")} onPress={() => navigation.navigate("NewHomework", { group: id })} />
              <Action icon="mail-outline" tone="blue" label={t("t_announce")} onPress={() => navigation.navigate("Announcement", { group: id })} />
              <Action icon="document-text-outline" tone="teal" label={t("t_reportShort")} onPress={() => navigation.navigate("ParentReport", { group: id })} />
            </View>

            <Caption title={t("t_upcomingLessons")} />
            <Card style={styles.list}>
              {!upcoming.length ? <EmptyState icon="calendar-outline" title={t("t_noLessonsWeek")} /> : null}
              {upcoming.map((l, i) => (
                <PressableScale
                  key={l.id}
                  scaleTo={0.98}
                  onPress={() => navigation.navigate("TeacherLesson", { id: l.id })}
                  style={[styles.lesson, i < upcoming.length - 1 && styles.rowLine]}
                >
                  <View style={styles.dateBox}>
                    <Text style={[styles.dateDay, isSameDay(l.startsAt, now) && { color: colors.teal }]}>{l.startsAt.getDate()}</Text>
                    <Text style={styles.dateMonth}>{formatDayMonth(l.startsAt, language).replace(/^\d+\s*/, "")}</Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.lessonTitle} numberOfLines={1}>
                      {l.topic || l.course_name || l.group_name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {`${formatClock(l.startsAt)}–${formatClock(l.endsAt)}`}
                      {l.room_name ? ` · ${t("t_room", { room: l.room_name })}` : ""}
                    </Text>
                  </View>
                  {isSameDay(l.startsAt, now) ? <Pill label={t("t_today")} tone="teal" /> : <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />}
                </PressableScale>
              ))}
            </Card>
          </Stagger>
        ) : null}

        {tab === "students" ? (
          <Card style={styles.list}>
            {!students.length ? <EmptyState icon="people-outline" title={t("t_noStudents")} /> : null}
            {!marks && students.length ? <Skeleton height={20} /> : null}
            {students.map((s, i) => {
              const pct = marks ? attendancePct(byStudent[s.id] || []) : null;
              const tone = pct == null ? "gray" : pct >= 80 ? "teal" : pct >= 60 ? "amber" : "red";
              return (
                <PressableScale
                  key={s.id}
                  scaleTo={0.98}
                  onPress={() => navigation.navigate("StudentCard", { id: s.id, group: id })}
                  accessibilityRole="button"
                  accessibilityLabel={s.full_name}
                  style={[styles.lesson, i < students.length - 1 && styles.rowLine]}
                >
                  <Avatar name={s.full_name} size={40} />
                  <View style={styles.flex}>
                    <Text style={styles.lessonTitle} numberOfLines={1}>
                      {s.full_name}
                    </Text>
                    <Text style={styles.sub}>
                      {t("t_visits", { n: (byStudent[s.id] || []).filter((m) => m.status !== "absent").length, total: (byStudent[s.id] || []).length })}
                    </Text>
                  </View>
                  {marks ? <Pill label={pct == null ? "—" : `${pct}%`} tone={tone} dot={false} /> : null}
                  <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                </PressableScale>
              );
            })}
          </Card>
        ) : null}

        {tab === "homework" ? (
          <Card>
            <ListRow
              icon="grid-outline"
              tone="teal"
              title={t("t_heatmap")}
              subtitle={t("t_heatmapSub")}
              onPress={() => navigation.navigate("TopicHeatmap", { group: id })}
              last={!homeworks.length}
            />
            {!homeworks.length ? <EmptyState icon="document-text-outline" title={t("t_noHomework")} /> : null}
            {homeworks.map((h, i) => (
              <ListRow
                key={h.id}
                icon="document-text-outline"
                tone="blue"
                title={h.title}
                subtitle={t("t_handedIn", { n: (h.submitted_count || 0) + (h.graded_count || 0), total: h.total_students || 0 })}
                onPress={() => navigation.navigate("TeacherHomework", { id: h.id })}
                last={i === homeworks.length - 1}
              />
            ))}
          </Card>
        ) : null}

        {tab === "news" ? (
          <>
            <PrimaryButton tone="teal" icon="add" title={t("t_newAnnouncement")} onPress={() => navigation.navigate("Announcement", { group: id })} />
            {!sent ? <Skeleton height={100} /> : null}
            {sent && !sent.length ? <EmptyState icon="megaphone-outline" title={t("t_noAnnouncements")} body={t("t_noAnnouncementsBody")} /> : null}
            <Stagger gap={space[2]}>
              {(sent || []).map((n) => {
                const total = n.recipients_count || 0;
                return (
                  <Card key={n.id} style={styles.news}>
                    <View style={styles.newsTop}>
                      <IconTile icon="megaphone-outline" tone="blue" size={36} />
                      <View style={styles.flex}>
                        <Text style={styles.lessonTitle} numberOfLines={1}>
                          {n.title}
                        </Text>
                        <Text style={styles.sub}>{`${formatDayMonth(new Date(n.created_at), language)} · ${formatClock(new Date(n.created_at))}`}</Text>
                      </View>
                    </View>
                    <Text style={styles.newsBody} numberOfLines={3}>
                      {n.message}
                    </Text>
                    <View style={styles.newsRead}>
                      <View style={styles.flex}>
                        <ProgressBar value={total ? (n.read_count || 0) / total : 0} color={colors.teal} height={5} />
                      </View>
                      <Text style={styles.sub}>{t("t_readOf", { n: n.read_count || 0, total })}</Text>
                    </View>
                  </Card>
                );
              })}
            </Stagger>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ value, label, color, loading, onPress }) {
  const styles = useStyles(makeStyles);
  return (
    <Card style={styles.tile} onPress={onPress} accessibilityLabel={label}>
      <Text style={[styles.tileValue, { color }]}>{loading ? "…" : value == null ? "—" : `${value}%`}</Text>
      <Text style={styles.sub} numberOfLines={2}>
        {label}
      </Text>
    </Card>
  );
}

function Action({ icon, tone, label, onPress }) {
  const styles = useStyles(makeStyles);
  return (
    <Card onPress={onPress} style={styles.action} accessibilityLabel={label}>
      <IconTile icon={icon} tone={tone} size={36} />
      <Text style={styles.actionLabel} numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  header: { width: "100%", maxWidth: MAX_CONTENT, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  title: { ...type.h2, color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  content: {
    width: "100%",
    maxWidth: MAX_CONTENT,
    alignSelf: "center",
    paddingHorizontal: space[5],
    paddingTop: space[2],
    paddingBottom: space[12],
    gap: space[3],
  },
  hero: {
    backgroundColor: c.navy,
    borderRadius: radius.xl,
    padding: space[5],
    gap: space[2],
    overflow: "hidden",
  },
  heroKicker: { fontSize: 12, letterSpacing: 0.8, fontFamily: "Inter_700Bold", color: "#2BC4B0" },
  heroTitle: { ...type.h2, color: "#FFFFFF" },
  heroSub: { ...type.caption, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.75)" },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  actions: { flexDirection: "row", gap: space[2] },
  action: { flex: 1, alignItems: "center", gap: space[2], padding: space[3] },
  actionLabel: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  list: { padding: 0, overflow: "hidden" },
  lesson: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  dateBox: { width: 40, alignItems: "center" },
  dateDay: { ...type.h2, color: c.textPrimary },
  dateMonth: { ...type.caption, color: c.textSecondary, textTransform: "lowercase" },
  lessonTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  news: { gap: space[2] },
  newsTop: { flexDirection: "row", alignItems: "center", gap: space[3] },
  newsBody: { ...type.bodySmall, color: c.textPrimary },
  newsRead: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
