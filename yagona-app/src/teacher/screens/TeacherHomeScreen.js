// 2.1 «Сегодня»: the lesson now, one big «Начать урок», then what needs attention.
import { Ionicons } from "@expo/vector-icons";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useScrollToTop } from "@react-navigation/native";
import { useRef } from "react";
import { Avatar, Card, IconTile, Pill, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { LiveDot, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth, formatLongDate, firstName, startOfWeekMonday } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, TeacherHeader, WeekStrip } from "../components";
import { isSameDay } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export default function TeacherHomeScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { loading, refreshing, error, view, refresh, retry, center } = useTeacher();
  const scrollRef = useRef(null);
  useScrollToTop(scrollRef);
  const now = new Date();

  if (error && !view) return <ErrorBox onRetry={retry} />;

  const name = view?.me?.name || "";
  const dash = view?.dashboard;
  const pending = view?.queue.length ?? dash?.pending_reviews ?? 0;
  const greeting = t(greetingKey(now));

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.safe}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FFFFFF" colors={[colors.blue]} />}
    >
      <TeacherHeader
        kicker={formatLongDate(now, language)}
        title={name ? `${greeting},\n${firstName(name)}` : greeting}
        avatarName={name}
        avatarUri={view?.me?.photo_url}
        avatarKey={view?.me?.avatar}
        onAvatar={() => navigation.navigate("TeacherProfile")}
        stats={[
          { value: view ? view.today.length : null, label: t("t_lessonsWord", { count: view?.today.length ?? 0 }).replace(/^\d+\s*/, "") },
          { value: dash?.students_count ?? null, label: t("t_studentsLabel") },
          { value: view ? pending : null, label: t("t_toReview"), onPress: () => navigation.navigate("Review") },
        ]}
      >
        {center?.tenant_name ? (
          <View style={styles.centerChip}>
            <View style={styles.centerDot} />
            <Text style={styles.centerText} numberOfLines={1}>
              {center.tenant_name}
            </Text>
          </View>
        ) : null}
      </TeacherHeader>

      <View style={styles.body}>
        <Stagger gap={space[3]}>
          {view ? (
            <>
              <Caption title={t("t_thisWeek")} action={t("t_schedule")} onAction={() => navigation.navigate("TeacherWeek")} />
              <WeekStrip
                monday={startOfWeekMonday(now)}
                selected={now}
                countOf={(day) => view.lessons.filter((l) => isSameDay(l.startsAt, day)).length}
                onSelect={(day) => navigation.navigate("TeacherWeek", { day: day.toISOString() })}
              />
            </>
          ) : null}
          <Caption title={t("t_now")} />
          {loading && !view ? <Skeleton height={190} /> : <NowCard lesson={view?.current} now={now} navigation={navigation} />}

          {/* The main jobs of a teacher as big labelled buttons, each with a one-line hint. */}
          <Caption title={t("t_qaTitle")} />
          <QuickActions pending={pending} navigation={navigation} />

          {view ? <Attention view={view} navigation={navigation} /> : null}

          {view && view.today.length > 1 ? (
            <>
              <Caption title={t("t_todayLessons")} />
              <Card style={styles.list}>
                {view.today.map((lesson, i) => (
                  <LessonRow
                    key={lesson.id}
                    lesson={lesson}
                    last={i === view.today.length - 1}
                    onPress={() => navigation.navigate(lesson.needsAttendance ? "TeacherLesson" : "LessonStart", { id: lesson.id })}
                  />
                ))}
              </Card>
            </>
          ) : null}

          {view ? <WeekAhead view={view} now={now} navigation={navigation} /> : null}

        </Stagger>
      </View>
    </ScrollView>
  );
}

const QUICK_ACTIONS = [
  { key: "homework", icon: "add-circle-outline", tone: "blue", route: "NewHomework" },
  { key: "review", icon: "checkmark-done-outline", tone: "amber", route: "Review", badge: true },
  { key: "vocab", icon: "language-outline", tone: "teal", route: "VocabLists" },
  { key: "schedule", icon: "calendar-outline", tone: "violet", route: "TeacherWeek" },
];

function QuickActions({ pending, navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const tones = {
    blue: [colors.softBlue, colors.blue],
    amber: [colors.softAmber, colors.amber],
    teal: [colors.softTeal, colors.teal],
    violet: [colors.softViolet || colors.softBlue, colors.violet || colors.blue],
  };
  return (
    <View style={styles.qaGrid}>
      {QUICK_ACTIONS.map((item) => {
        const [bg, fg] = tones[item.tone];
        const count = item.badge ? pending : 0;
        return (
          <Pressable
            key={item.key}
            onPress={() => navigation.navigate(item.route)}
            accessibilityRole="button"
            accessibilityLabel={`${t(`t_qa_${item.key}`)}. ${t(`t_qa_${item.key}Hint`)}`}
            style={({ pressed }) => [styles.qaBtn, pressed && styles.qaPressed]}
          >
            <View style={styles.qaTop}>
              <View style={[styles.qaIcon, { backgroundColor: bg }]}>
                <Ionicons name={item.icon} size={22} color={fg} />
              </View>
              {count ? (
                <View style={styles.qaBadge}>
                  <Text style={styles.qaBadgeText}>{count > 99 ? "99+" : count}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.qaTitle} numberOfLines={1}>
              {t(`t_qa_${item.key}`)}
            </Text>
            <Text style={styles.qaHint} numberOfLines={2}>
              {t(`t_qa_${item.key}Hint`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function greetingKey(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "helloMorning";
  if (hour >= 12 && hour < 18) return "helloDay";
  return "helloEvening";
}

function NowCard({ lesson, now, navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  if (!lesson) {
    return (
      <Card style={styles.nowEmpty}>
        <IconTile icon="cafe-outline" tone="blue" />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{t("t_noLessonsTitle")}</Text>
          <Text style={styles.rowSub}>{t("t_noLessonsBody")}</Text>
        </View>
      </Card>
    );
  }
  const mins = Math.round((lesson.startsAt - now) / 60000);
  const today = isSameDay(lesson.startsAt, now);
  const badge = lesson.live
    ? { label: t("t_liveNow"), tone: "teal" }
    : today
      ? { label: mins < 60 ? t("t_inMinutes", { count: mins }) : t("t_todayAt", { time: formatClock(lesson.startsAt) }), tone: "teal" }
      : { label: formatDayMonth(lesson.startsAt, language), tone: "blue" };
  const canStart = lesson.live || (today && mins <= 30);
  return (
    <Card style={styles.now}>
      <View style={styles.nowTop}>
        {lesson.live ? (
          <View style={styles.livePill}>
            <LiveDot color={styles.ok.color} />
            <Text style={styles.ok}>{badge.label}</Text>
          </View>
        ) : (
          <Pill label={badge.label} tone={badge.tone} />
        )}
        <Text style={styles.time}>
          {formatClock(lesson.startsAt)}–{formatClock(lesson.endsAt)}
        </Text>
      </View>
      <Text style={styles.nowTitle} numberOfLines={2}>
        {[lesson.group_name, lesson.course_name].filter(Boolean).join(" · ")}
      </Text>
      <Text style={styles.rowSub} numberOfLines={2}>
        {[lesson.topic, lesson.room_name ? t("t_room", { room: lesson.room_name }) : null].filter(Boolean).join(" · ")}
      </Text>
      <View style={styles.metaRow}>
        <Ionicons name="people-outline" size={16} color={styles.rowSub.color} />
        <Text style={styles.rowSub}>{t("t_studentsCount", { count: lesson.expected })}</Text>
        {lesson.marked ? (
          <>
            <Ionicons name="checkmark-circle" size={16} color={styles.ok.color} />
            <Text style={styles.ok}>{t("t_marked", { n: lesson.marked, total: lesson.expected })}</Text>
          </>
        ) : null}
      </View>
      <PrimaryButton
        tone="teal"
        icon={lesson.marked ? "create-outline" : "play"}
        title={canStart ? (lesson.marked ? t("t_editAttendance") : t("t_startLesson")) : t("t_openLesson")}
        onPress={() => navigation.navigate(lesson.marked ? "TeacherLesson" : "LessonStart", { id: lesson.id })}
      />
    </Card>
  );
}

// «Требует внимания» on the home screen: the first few items, the rest on 2.2.
export function attentionRows(view, navigation, t, language) {
  const urgent = [];
  const review = [];
  const people = [];
  view.unmarked.forEach((lesson) => {
    urgent.push({
      key: `l-${lesson.id}`,
      icon: "checkbox-outline",
      tone: "blue",
      title: t("t_notMarked", { group: lesson.group_name }),
      sub: `${formatDayMonth(lesson.startsAt, language)} · ${formatClock(lesson.startsAt)}`,
      onPress: () => navigation.navigate("TeacherLesson", { id: lesson.id }),
    });
  });
  view.streaks.forEach((row) => {
    urgent.push({
      key: `s-${row.student.id}`,
      avatar: row.student.full_name,
      title: row.student.full_name,
      sub: `${t("t_missedInRow", { count: row.streak })} · ${row.groupName}`,
      badge: { label: t("t_missedShort", { n: row.streak }), tone: "red" },
      onPress: () => navigation.navigate("StudentCard", { id: row.student.id, group: row.group }),
    });
  });
  const byHomework = [];
  view.queue.forEach((s) => {
    let row = byHomework.find((x) => x.homework === s.homework);
    if (!row) byHomework.push((row = { homework: s.homework, title: s.homework_title, group: s.groupName, n: 0, late: 0 }));
    row.n += 1;
    if (s.status === "late") row.late += 1;
  });
  byHomework.forEach((row) => {
    review.push({
      key: `h-${row.homework}`,
      icon: "document-text-outline",
      tone: "blue",
      title: row.title,
      sub: [row.group, row.late ? t("t_lateCount", { n: row.late }) : null].filter(Boolean).join(" · "),
      badge: { label: String(row.n), tone: "amber" },
      onPress: () => navigation.navigate("BatchGrade", { homework: row.homework }),
    });
  });
  view.lowAttendance.forEach((row) => {
    people.push({
      key: `p-${row.student.id}`,
      avatar: row.student.full_name,
      title: row.student.full_name,
      sub: `${t("t_attendanceIs", { pct: row.pct })} · ${row.groupName}`,
      badge: { label: `${row.pct}%`, tone: "amber" },
      onPress: () => navigation.navigate("StudentCard", { id: row.student.id, group: row.group }),
    });
  });
  view.silentHomeworks.forEach((h) => {
    people.push({
      key: `q-${h.id}`,
      icon: "hourglass-outline",
      tone: "blue",
      title: h.title,
      sub: `${t("t_nobodyHanded")} · ${h.group_name}`,
      onPress: () => navigation.navigate("TeacherHomework", { id: h.id }),
    });
  });
  return { urgent, review, people };
}

export function AttentionList({ rows }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Card style={styles.list}>
      {rows.map((row, i) => (
        <Card
          key={row.key}
          onPress={row.onPress}
          style={[styles.row, i < rows.length - 1 && styles.rowLine]}
          accessibilityLabel={row.title}
        >
          {row.avatar ? <Avatar name={row.avatar} size={40} /> : <IconTile icon={row.icon} tone={row.tone} size={40} />}
          <View style={styles.flex}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {row.title}
            </Text>
            <Text style={styles.rowSub} numberOfLines={1}>
              {row.sub}
            </Text>
          </View>
          {row.badge ? <Pill label={row.badge.label} tone={row.badge.tone} dot={false} /> : null}
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Card>
      ))}
    </Card>
  );
}

function Attention({ view, navigation }) {
  const { t, language } = useLanguage();
  const { urgent, review, people } = attentionRows(view, navigation, t, language);
  const rows = [];
  if (view.queue.length) {
    rows.push({
      key: "review",
      icon: "document-text-outline",
      tone: "blue",
      title: t("t_worksWaiting", { count: view.queue.length }),
      sub: t("t_groupsCount", { count: new Set(view.queue.map((s) => s.group)).size }),
      badge: { label: String(view.queue.length), tone: "amber" },
      onPress: () => navigation.navigate("Review"),
    });
  }
  rows.unshift(...urgent.slice(0, 3));
  rows.push(...people.slice(0, 4 - Math.min(4, rows.length)));
  if (!rows.length) return null;
  const total = urgent.length + review.length + people.length;
  return (
    <>
      <Caption
        title={t("t_attention")}
        action={total > rows.length || review.length ? t("t_allCount", { n: total }) : null}
        onAction={() => navigation.navigate("TeacherAttention")}
      />
      <AttentionList rows={rows.slice(0, 4)} />
    </>
  );
}

function WeekAhead({ view, now, navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const upcoming = view.lessons.filter((l) => l.startsAt > now && !isSameDay(l.startsAt, now)).slice(0, 4);
  if (!upcoming.length) return null;
  return (
    <>
      <Caption title={t("t_nextDays")} />
      <Card style={styles.list}>
        {upcoming.map((lesson, i) => (
          <LessonRow
            key={lesson.id}
            lesson={lesson}
            withDate
            last={i === upcoming.length - 1}
            onPress={() => navigation.navigate("LessonStart", { id: lesson.id })}
          />
        ))}
      </Card>
    </>
  );
}

export function LessonRow({ lesson, onPress, last, withDate }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  return (
    <Card onPress={onPress} style={[styles.row, !last && styles.rowLine]} accessibilityLabel={lesson.group_name}>
      <View style={styles.timeBox}>
        <Text style={styles.timeBig}>{formatClock(lesson.startsAt)}</Text>
        {withDate ? <Text style={styles.timeSmall}>{formatDayMonth(lesson.startsAt, language)}</Text> : null}
      </View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {[lesson.group_name, lesson.course_name].filter(Boolean).join(" · ")}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {[lesson.room_name ? t("t_room", { room: lesson.room_name }) : null, t("t_studentsCount", { count: lesson.expected })]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      </View>
      {lesson.needsAttendance ? <Pill label={t("t_markShort")} tone="red" /> : lesson.marked ? <Pill label={t("t_done")} tone="teal" /> : null}
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  qaGrid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  qaBtn: {
    flexGrow: 1,
    flexBasis: "45%",
    minHeight: 128,
    gap: 6,
    padding: space[4],
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  qaPressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  qaTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 4 },
  qaIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  qaBadge: { minWidth: 26, height: 26, borderRadius: 13, paddingHorizontal: 7, alignItems: "center", justifyContent: "center", backgroundColor: c.red },
  qaBadgeText: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#fff" },
  qaTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  qaHint: { ...type.caption, fontSize: 13, lineHeight: 17, color: c.textSecondary },
  scroll: { paddingBottom: space[12] },
  body: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[4], gap: space[3] },
  centerChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: "100%",
  },
  centerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.teal },
  centerText: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  now: { gap: space[3] },
  nowEmpty: { flexDirection: "row", alignItems: "center", gap: space[3] },
  nowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  time: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  nowTitle: { ...type.h2, color: c.textPrimary },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  livePill: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.softTeal, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  ok: { ...type.bodySmall, color: c.teal, fontFamily: "Inter_600SemiBold" },
  list: { padding: 0, overflow: "hidden" },
  row: {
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
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowSub: { ...type.bodySmall, color: c.textSecondary },
  timeBox: { width: 54, alignItems: "flex-start" },
  timeBig: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  timeSmall: { ...type.caption, color: c.textSecondary },
});
