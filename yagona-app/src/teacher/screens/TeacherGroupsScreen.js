// 4.1 «Группы» (Figma): groups sorted under their course, schedule line,
// course progress bar and the number of students.
import { useRef, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useScrollToTop } from "@react-navigation/native";
import { Card, EmptyState, Pill, ProgressBar, Segmented, Skeleton } from "../../components/ui";
import { PressableScale, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, TeacherHeader } from "../components";
import { courseProgress, groupBadge, scheduleLine } from "../schedule";
import { useTeacher } from "../TeacherProvider";
import { getAll } from "../data";
import { COLUMN } from "../../layout";


export default function TeacherGroupsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { loading, refreshing, error, view, refresh, retry } = useTeacher();
  const [tab, setTab] = useState("active");
  const [archive, setArchive] = useState(null);
  const scrollRef = useRef(null);
  useScrollToTop(scrollRef);

  const openArchive = (value) => {
    setTab(value);
    if (value === "archive" && archive === null) {
      Promise.all([getAll("/groups?status=completed"), getAll("/groups?status=archived")])
        .then(([a, b]) => setArchive([...a, ...b]))
        .catch(() => setArchive([]));
    }
  };

  if (error && !view) return <ErrorBox onRetry={retry} />;
  const groups = tab === "active" ? view?.groups || [] : archive || [];
  const students = view?.dashboard?.students_count;

  // Group the list by course, as in the design («АНГЛИЙСКИЙ», «МАТЕМАТИКА»).
  const sections = [];
  groups.forEach((g) => {
    const title = view?.courseName(g.course) || "";
    let section = sections.find((s) => s.title === title);
    if (!section) sections.push((section = { title, items: [] }));
    section.items.push(g);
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
        kicker={view ? `${t("t_groupsCount", { count: view.groups.length })}${students != null ? ` · ${t("t_studentsCount", { count: students })}` : ""}` : " "}
        title={t("t_groups")}
        avatarName={view?.me?.name}
        avatarUri={view?.me?.photo_url}
        avatarKey={view?.me?.avatar}
        onAvatar={() => navigation.navigate("TeacherProfile")}
      />
      <View style={styles.body}>
        <Segmented
          value={tab}
          onChange={openArchive}
          options={[
            { value: "active", label: view ? `${t("t_active")} · ${view.groups.length}` : t("t_active") },
            { value: "archive", label: t("t_archive") },
          ]}
        />
        {(loading && !view) || (tab === "archive" && archive === null) ? <Skeleton height={110} /> : null}
        {view && !groups.length && !(tab === "archive" && archive === null) ? (
          <EmptyState icon="people-outline" title={tab === "active" ? t("t_noGroups") : t("t_noArchive")} body={tab === "active" ? t("t_noGroupsBody") : null} />
        ) : null}
        <Stagger gap={space[3]}>
          {sections.map((section) => (
            <View key={section.title} style={styles.section}>
              {section.title ? <Caption title={section.title} /> : null}
              <Card style={styles.list}>
                {section.items.map((group, i) => {
                  const progress = courseProgress(group);
                  const line = scheduleLine(view.rules, group.id, language);
                  const last = i === section.items.length - 1;
                  return (
                    <PressableScale
                      key={group.id}
                      scaleTo={0.98}
                      onPress={() => navigation.navigate("TeacherGroup", { id: group.id, group })}
                      accessibilityRole="button"
                      accessibilityLabel={group.name}
                      style={[styles.row, !last && styles.rowLine]}
                    >
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{groupBadge(group.name)}</Text>
                      </View>
                      <View style={styles.flex}>
                        <View style={styles.titleRow}>
                          <Text style={[styles.title, styles.flex]} numberOfLines={1}>
                            {[group.name, view.courseName(group.course)].filter(Boolean).join(" · ")}
                          </Text>
                          {group.status !== "active" ? <Pill label={t(`t_gs_${group.status}`)} tone="gray" /> : null}
                        </View>
                        {line ? <Text style={styles.sub}>{line}</Text> : null}
                        <View style={styles.progressRow}>
                          <View style={styles.flex}>
                            <ProgressBar value={progress ?? 0} color={colors.blue} height={5} />
                          </View>
                          <Text style={styles.meta}>
                            {progress != null ? `${Math.round(progress * 100)}% · ` : ""}
                            {t("t_studentsShort", { n: group.active_students || 0 })}
                          </Text>
                        </View>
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
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  scroll: { paddingBottom: space[12] },
  body: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[4], gap: space[3] },
  section: { gap: space[2] },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[4], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  badge: { width: 40, height: 40, borderRadius: radius.m, alignItems: "center", justifyContent: "center", backgroundColor: c.navy },
  badgeText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  title: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary, marginTop: 2 },
  progressRow: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: space[2] },
  meta: { ...type.caption, color: c.textSecondary },
});
