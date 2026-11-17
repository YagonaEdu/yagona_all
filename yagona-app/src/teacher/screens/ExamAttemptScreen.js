// One student's answers on a word exam (/vocab-attempts/{id}): the score,
// then every question with the student's answer and the right one.
// Chips switch between the student's attempts on the same exam.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, Card, Chips, EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { CountText, FadeIn, Stagger } from "../../components/motion";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { ErrorBox, StackHeader } from "../components";
import { getAll } from "../data";
import { COLUMN } from "../../layout";

export default function ExamAttemptScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [id, setId] = useState(route.params?.id);
  const [attempt, setAttempt] = useState(null);
  const [others, setOthers] = useState([]);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("all");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setAttempt(null);
    api
      .get(`/vocab-attempts/${id}`)
      .then((a) => {
        if (cancelled) return;
        setAttempt(a);
        setFailed(false);
        // The student's other finished attempts on this exam, oldest first.
        getAll(`/vocab-attempts?exam=${a.exam}&student=${a.student}&ordering=started_at`)
          .then((rows) => !cancelled && setOthers(rows.filter((r) => r.status !== "in_progress")))
          .catch(() => {});
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [id, reload]);

  const review = attempt?.review || [];
  const wrong = review.filter((q) => !q.is_correct);
  const shown = filter === "wrong" ? wrong : review;
  const when = attempt?.finished_at ? new Date(attempt.finished_at) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={attempt?.student_name || t("t_exAnswers")}
        sub={attempt ? [attempt.exam_title, when ? `${formatDayMonth(when, language)}, ${formatClock(when)}` : null].filter(Boolean).join(" · ") : " "}
        onBack={() => navigation.goBack()}
        right={attempt ? <IconButton icon="person-outline" label={t("t_studentCard")} onPress={() => navigation.navigate("StudentCard", { id: attempt.student })} /> : null}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {failed ? <ErrorBox onRetry={() => setReload((n) => n + 1)} /> : null}
        {!attempt && !failed ? <Skeleton height={200} /> : null}
        {attempt ? (
          <Stagger key={id} gap={space[3]}>
            {others.length > 1 ? (
              <Chips
                options={others.map((o, i) => ({ value: o.id, label: `${t("t_exAttemptN", { n: i + 1 })} · ${o.score_percent ?? "—"}%` }))}
                value={id}
                onChange={setId}
              />
            ) : null}

            <FadeIn style={styles.hero}>
              <Avatar name={attempt.student_name} size={48} />
              <View style={styles.flex}>
                <CountText value={attempt.score_percent} suffix="%" style={[styles.score, { color: attempt.passed ? colors.teal : colors.red }]} />
                <Text style={styles.sub}>{t("t_exCorrectOf", { n: attempt.correct_count ?? 0, total: attempt.total ?? review.length })}</Text>
              </View>
              <Pill
                label={attempt.passed ? t("t_exPassedPill") : t("t_exFailedPill")}
                tone={attempt.passed ? "teal" : "red"}
                dot={false}
              />
            </FadeIn>

            {review.length ? (
              <Chips
                options={[
                  { value: "all", label: `${t("t_exAll")} · ${review.length}` },
                  { value: "wrong", label: `${t("t_exMistakes")} · ${wrong.length}` },
                ]}
                value={filter}
                onChange={setFilter}
              />
            ) : null}
            {!review.length ? <EmptyState icon="hourglass-outline" title={t("t_exNoReview")} /> : null}
            {filter === "wrong" && review.length && !wrong.length ? <EmptyState icon="happy-outline" title={t("t_exNoMistakes")} /> : null}

            {shown.length ? (
              <Card style={styles.list}>
                {shown.map((q, i) => (
                  <View key={q.id} style={[styles.row, i < shown.length - 1 && styles.rowLine]}>
                    <View style={[styles.mark, { backgroundColor: q.is_correct ? colors.softTeal : colors.softRed }]}>
                      <Ionicons name={q.is_correct ? "checkmark" : "close"} size={16} color={q.is_correct ? colors.teal : colors.red} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.prompt}>{`${q.order}. ${q.prompt}`}</Text>
                      <Text style={[styles.answer, { color: q.is_correct ? colors.teal : colors.red }]}>
                        {q.given_answer ? q.given_answer : t("t_exNoAnswer")}
                      </Text>
                      {!q.is_correct ? <Text style={styles.sub}>{`${t("t_exAnswer")}: ${q.expected}`}</Text> : null}
                    </View>
                    <Text style={styles.kind}>{q.question_type === "typing" ? "Aa" : "ABC"}</Text>
                  </View>
                ))}
              </Card>
            ) : null}
          </Stagger>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  hero: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[4], borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  score: { ...type.h1 },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  mark: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  prompt: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  answer: { ...type.bodySmall, fontFamily: "Inter_600SemiBold" },
  kind: { fontSize: 10, fontFamily: "Inter_700Bold", color: c.textSecondary },
});
