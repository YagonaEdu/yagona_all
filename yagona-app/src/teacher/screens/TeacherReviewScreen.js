// 5.1 «Очередь проверки» (Figma): handed-in work waiting for a grade,
// filtered by group and listed under its homework.
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useScrollToTop } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { Avatar, Card, Chips, EmptyState, IconTile, Pill, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { PressableScale, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth, formatLongDate, isSameDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, TeacherHeader } from "../components";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export function workKind(s, t) {
  if (s.files?.length) return { label: t("t_kindFile", { n: s.files.length }), tone: "blue" };
  if (s.link) return { label: t("t_kindLink"), tone: "blue" };
  return { label: t("t_kindText"), tone: "blue" };
}

export function submittedLabel(date, language, t) {
  if (!date) return "";
  const d = new Date(date);
  const now = new Date();
  if (isSameDay(d, now)) return formatClock(d);
  const days = Math.floor((now - d) / 86400000);
  if (days <= 1) return t("t_yesterday");
  if (days < 7) return t("t_daysAgo", { count: days });
  return formatDayMonth(d, language);
}

export default function TeacherReviewScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { loading, refreshing, error, view, refresh, retry } = useTeacher();
  const [group, setGroup] = useState("all");
  const scrollRef = useRef(null);
  useScrollToTop(scrollRef);

  if (error && !view) return <ErrorBox onRetry={retry} />;
  const queue = view?.queue || [];
  const shown = group === "all" ? queue : queue.filter((s) => s.group === group);
  const graded = (view?.homeworks || []).reduce((sum, h) => sum + (h.graded_count || 0), 0);

  const groupOptions = [{ value: "all", label: `${t("all")} · ${queue.length}` }];
  (view?.groups || []).forEach((g) => {
    const n = queue.filter((s) => s.group === g.id).length;
    if (n) groupOptions.push({ value: g.id, label: `${g.name} · ${n}` });
  });

  const sections = [];
  shown.forEach((s) => {
    let section = sections.find((x) => x.homework === s.homework);
    if (!section) sections.push((section = { homework: s.homework, title: s.homework_title, group: s.groupName, items: [] }));
    section.items.push(s);
  });

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.safe}
      contentContainerStyle={styles.scroll}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#FFFFFF" colors={[colors.blue]} />}
      showsVerticalScrollIndicator={false}
    >
      <TeacherHeader
        kicker={formatLongDate(new Date(), language)}
        title={t("t_review")}
        avatarName={view?.me?.name}
        avatarUri={view?.me?.photo_url}
        avatarKey={view?.me?.avatar}
        onAvatar={() => navigation.navigate("TeacherProfile")}
        stats={[
          { value: view ? queue.length : null, label: t("t_waiting") },
          { value: view ? graded : null, label: t("t_graded") },
          { value: view ? view.homeworks.length : null, label: t("t_homeworksLabel") },
        ]}
      />
      <View style={styles.body}>
        {groupOptions.length > 2 ? <Chips options={groupOptions} value={group} onChange={setGroup} /> : null}
        <PressableScale scaleTo={0.98} onPress={() => navigation.navigate("Exams")} style={styles.exams} accessibilityRole="button" accessibilityLabel={t("t_exams")}>
          <IconTile icon="school-outline" tone="teal" size={40} />
          <View style={styles.flex}>
            <Text style={styles.name}>{t("t_exams")}</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {t("t_examsSub")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </PressableScale>
        {loading && !view ? <Skeleton height={140} /> : null}
        {view && !shown.length ? (
          <EmptyState icon="checkmark-done-outline" title={t("t_queueEmpty")} body={t("t_queueEmptyBody")} />
        ) : null}
        {shown.length > 1 ? (
          <PrimaryButton
            tone="teal"
            icon="swap-horizontal"
            title={t("t_swipeModeLong", { count: shown.length })}
            onPress={() => navigation.navigate("SwipeGrade", group === "all" ? {} : { group })}
          />
        ) : null}
        <Stagger gap={space[3]}>
          {sections.map((section) => (
            <View key={section.homework} style={styles.section}>
              <Caption
                title={[section.title, section.group].filter(Boolean).join(" · ")}
                action={section.items.length > 1 ? t("t_batch") : t("t_allWorks")}
                onAction={() =>
                  section.items.length > 1
                    ? navigation.navigate("BatchGrade", { homework: section.homework })
                    : navigation.navigate("TeacherHomework", { id: section.homework })
                }
              />
              <Card style={styles.list}>
                {section.items.map((s, i) => {
                  const kind = workKind(s, t);
                  return (
                    <PressableScale
                      key={s.id}
                      scaleTo={0.98}
                      onPress={() => navigation.navigate("Grade", { id: s.id })}
                      accessibilityRole="button"
                      accessibilityLabel={s.student_name}
                      style={[styles.row, i < section.items.length - 1 && styles.rowLine]}
                    >
                      <Avatar name={s.student_name} size={40} />
                      <View style={styles.flex}>
                        <Text style={styles.name} numberOfLines={1}>
                          {s.student_name}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {s.text ? s.text : kind.label}
                        </Text>
                      </View>
                      <View style={styles.right}>
                        <Text style={[styles.when, s.status === "late" && { color: colors.red }]}>
                          {submittedLabel(s.submitted_at, language, t)}
                        </Text>
                        <Pill label={s.status === "late" ? t("t_late") : kind.label} tone={s.status === "late" ? "red" : kind.tone} dot={false} />
                      </View>
                    </PressableScale>
                  );
                })}
              </Card>
            </View>
          ))}
        </Stagger>
      </View>
    </ScrollView>
  );
}

const makeStyles = (c) => ({
  exams: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: 16,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  scroll: { paddingBottom: space[12] },
  body: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[4], gap: space[3] },
  section: { gap: space[2] },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  name: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  right: { alignItems: "flex-end", gap: 4 },
  when: { ...type.caption, color: c.textSecondary },
});
