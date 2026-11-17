// Word exams of the teacher's groups (/vocab-exams): each row shows whether the
// exam is a draft, coming, open or closed; a tap opens 5.5 «Результаты экзамена».
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Chips, EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { PressableScale, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { ErrorBox, StackHeader } from "../components";
import { getAll } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

// A draft is shown as a draft whatever its dates say.
export function examPill(exam, t) {
  if (!exam.is_published) return { label: t("t_exDraft"), tone: "amber" };
  if (exam.state === "upcoming") return { label: t("t_exUpcoming"), tone: "blue" };
  if (exam.state === "open") return { label: t("t_exOpen"), tone: "teal" };
  return { label: t("t_exClosed"), tone: "gray" };
}

export function examWhen(exam, language, t) {
  const fmt = (iso) => {
    const d = new Date(iso);
    return `${formatDayMonth(d, language)}, ${formatClock(d)}`;
  };
  // The server calls a draft "closed"; for a draft only the dates matter.
  const ended = exam.closes_at && new Date(exam.closes_at) <= new Date();
  if (exam.opens_at && new Date(exam.opens_at) > new Date()) return t("t_exOpensOn", { date: fmt(exam.opens_at) });
  if (exam.closes_at) return ended ? t("t_exClosedOn", { date: fmt(exam.closes_at) }) : t("t_exClosesOn", { date: fmt(exam.closes_at) });
  return t("t_exNoEnd");
}

export default function ExamsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { view } = useTeacher();
  const [exams, setExams] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [group, setGroup] = useState("all");

  const load = useCallback(async () => {
    try {
      setExams(await getAll("/vocab-exams"));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  // Reload on every visit: a new exam or a publish comes back here.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const groupIds = new Set((exams || []).map((e) => e.group));
  const groupOptions = [
    { value: "all", label: t("t_allGroups") },
    ...(view?.groups || []).filter((g) => groupIds.has(g.id)).map((g) => ({ value: g.id, label: g.name })),
  ];
  const shown = (exams || []).filter((e) => group === "all" || e.group === group);
  const order = { open: 0, upcoming: 1, closed: 2 };
  const sorted = [...shown].sort((a, b) => (order[a.state] ?? 3) - (order[b.state] ?? 3));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={t("t_exams")}
        sub={exams ? t("t_examsCount", { count: exams.length }) : " "}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.headActions}>
            <IconButton icon="book-outline" label={t("t_vocabLists")} onPress={() => navigation.navigate("VocabLists")} />
            <IconButton icon="add" label={t("t_newExam")} onPress={() => navigation.navigate("NewExam")} />
          </View>
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.textPrimary}
          />
        }
      >
        {groupOptions.length > 2 ? <Chips options={groupOptions} value={group} onChange={setGroup} /> : null}
        {failed && !exams ? <ErrorBox onRetry={load} /> : null}
        {!exams && !failed ? <Skeleton height={140} /> : null}
        {exams && !shown.length ? (
          <View style={styles.gap}>
            <EmptyState icon="school-outline" title={t("t_exNone")} body={t("t_exNoneBody")} />
            <PrimaryButton tone="teal" icon="add" title={t("t_newExam")} onPress={() => navigation.navigate("NewExam")} />
          </View>
        ) : null}
        <Stagger key={group} gap={space[2]}>
          {sorted.map((e) => {
            const pill = examPill(e, t);
            return (
              <PressableScale
                key={e.id}
                scaleTo={0.98}
                onPress={() => navigation.navigate("ExamResults", { id: e.id })}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={e.title}
              >
                <View style={[styles.icon, { backgroundColor: e.state === "open" && e.is_published ? colors.softTeal : colors.softGray }]}>
                  <Ionicons name="school-outline" size={20} color={e.state === "open" && e.is_published ? colors.teal : colors.textSecondary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>
                    {e.title}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {[e.group_name, e.list_title].filter(Boolean).join(" · ")}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {examWhen(e, language, t)}
                  </Text>
                </View>
                <Pill label={pill.label} tone={pill.tone} dot={e.state === "open" && e.is_published} />
              </PressableScale>
            );
          })}
        </Stagger>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  gap: { gap: space[3] },
  headActions: { flexDirection: "row", gap: space[1] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
