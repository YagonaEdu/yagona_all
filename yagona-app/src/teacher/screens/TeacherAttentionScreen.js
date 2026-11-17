// 2.2 «Требует внимания» (Figma): everything that waits for the teacher,
// split into urgent things, work to grade, and students or groups to look at.
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { EmptyState, Segmented, Skeleton } from "../../components/ui";
import { Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { useTeacher } from "../TeacherProvider";
import { AttentionList, attentionRows } from "./TeacherHomeScreen";
import { COLUMN } from "../../layout";

export default function TeacherAttentionScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view, refreshing, refresh } = useTeacher();
  const [tab, setTab] = useState("all");

  const rows = view ? attentionRows(view, navigation, t, language) : { urgent: [], review: [], people: [] };
  const students = rows.urgent.filter((r) => r.avatar);
  const sections =
    tab === "all"
      ? [
          { key: "urgent", title: t("t_urgent"), rows: rows.urgent },
          { key: "review", title: t("t_review"), rows: rows.review, action: rows.review.length ? t("t_swipeMode") : null, onAction: () => navigation.navigate("SwipeGrade") },
          { key: "people", title: t("t_studentsAndGroups"), rows: rows.people },
        ]
      : tab === "review"
        ? [{ key: "review", title: t("t_review"), rows: rows.review, action: rows.review.length ? t("t_swipeMode") : null, onAction: () => navigation.navigate("SwipeGrade") }]
        : [
            { key: "streak", title: t("t_missingInRow"), rows: students },
            { key: "low", title: t("t_lowAttendance"), rows: rows.people.filter((r) => r.avatar) },
          ];
  const shown = sections.filter((s) => s.rows.length);
  const total = rows.urgent.length + rows.review.length + rows.people.length;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader title={t("t_attention")} sub={view ? t("t_itemsCount", { count: total }) : " "} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.textPrimary} />}
      >
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "all", label: `${t("all")} · ${total}` },
            { value: "review", label: `${t("t_tabReview")} · ${rows.review.length}` },
            { value: "students", label: `${t("t_students")} · ${students.length + rows.people.filter((r) => r.avatar).length}` },
          ]}
        />
        {!view ? <Skeleton height={160} /> : null}
        {view && !shown.length ? <EmptyState icon="checkmark-done-outline" title={t("t_allCalm")} body={t("t_allCalmBody")} /> : null}
        <Stagger key={tab} gap={space[3]}>
          {shown.map((section) => (
            <View key={section.key} style={styles.section}>
              <Caption title={`${section.title} · ${section.rows.length}`} action={section.action} onAction={section.onAction} />
              <AttentionList rows={section.rows} />
            </View>
          ))}
        </Stagger>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  section: { gap: space[2] },
});
