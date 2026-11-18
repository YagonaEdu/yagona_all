// «Практика»: everything a student trains with, in one tab, so nothing has to
// be searched for. Words due today first (the daily habit), then the quizzes
// inside open tasks, the exams, and the word lists with progress.
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { BrandPattern, GirihBand } from "../components/BrandPattern";
import { Card, EmptyState, IconTile, PrimaryButton, ProgressBar, Screen, SectionTitle, Skeleton } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useVocab } from "../data/useVocab";
import { dueLabel } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Quiz steps of open tasks («миссии»): one row per task that still has one.
export function openQuizzes(assignments) {
  return assignments
    .filter((item) => (item.status === "new" || item.status === "rework") && item.mission?.steps?.length)
    .map((item) => {
      const quiz = item.mission.steps.find((step) => step.kind === "quiz");
      return quiz ? { item, quiz } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a.item.dueAt?.getTime() ?? Infinity) - (b.item.dueAt?.getTime() ?? Infinity));
}

export default function PracticeScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const study = useStudy();
  const vocab = useVocab();
  const now = new Date();
  const quizzes = openQuizzes(study.assignments);
  const exams = [...study.exams].sort((a, b) => {
    if ((a.status === "done") !== (b.status === "done")) return a.status === "done" ? 1 : -1;
    return (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity);
  });

  return (
    <Screen
      title={t("dz_practice")}
      refreshing={false}
      onRefresh={() => {
        vocab.reload();
        study.reload();
      }}
    >
      {/* Words due today: the one thing worth doing every day. */}
      {vocab.loading ? (
        <Skeleton height={170} />
      ) : (
        <View style={styles.hero}>
          <BrandPattern size={200} opacity={0.22} style={styles.heroPattern} />
          <View style={styles.heroHead}>
            <Ionicons name="language-outline" size={18} color="rgba(255,255,255,0.8)" />
            <Text style={styles.heroKicker}>{t("dz_vocab")}</Text>
          </View>
          <Text style={styles.heroTitle}>
            {vocab.due ? t("dz_wordsDue", { count: vocab.due }) : t("dz_wordsNoneDue")}
          </Text>
          <Text style={styles.heroBody}>{t("dz_vocabHow")}</Text>
          {vocab.due ? (
            <PrimaryButton
              title={t("dz_startReview")}
              tone="light"
              icon="play"
              onPress={() => navigation.navigate("Vocab")}
            />
          ) : null}
          <GirihBand style={styles.heroBand} color="rgba(43,196,176,0.28)" />
        </View>
      )}

      {/* Self-tests: the student builds a quiz from a word list or a lesson material. */}
      <Card onPress={() => navigation.navigate("SelfTests")} accessibilityLabel={t("st_entryTitle")} style={styles.selfTest}>
        <IconTile icon="sparkles-outline" tone="violet" size={44} />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{t("st_entryTitle")}</Text>
          <Text style={styles.rowSub}>{t("st_entrySub")}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Card>

      <SectionTitle title={t("dz_quizzes")} />
      {study.loading ? <Skeleton height={72} /> : null}
      {!study.loading && !quizzes.length ? <Text style={styles.muted}>{t("dz_noQuizzes")}</Text> : null}
      {quizzes.length ? (
        <View style={styles.list}>
          {quizzes.map(({ item, quiz }, index) => {
            const due = dueLabel(item.dueAt, now, t, language);
            return (
              <Pressable
                key={item.id}
                onPress={() => navigation.navigate("Assignment", { id: item.id })}
                accessibilityRole="button"
                accessibilityLabel={`${quiz.title}. ${item.title}`}
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.rowPressed]}
              >
                <IconTile icon="help-circle-outline" tone="violet" size={40} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {quiz.title}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[item.title, quiz.questions?.length ? t("dz_quizQuestions", { count: quiz.questions.length }) : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                <Text style={[styles.rowEnd, due.tone === "red" && { color: colors.red }]} numberOfLines={1}>
                  {due.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <SectionTitle title={t("exams")} />
      {study.loading ? <Skeleton height={72} /> : null}
      {!study.loading && !exams.length ? <Text style={styles.muted}>{t("noExams")}</Text> : null}
      {exams.length ? (
        <View style={styles.list}>
          {exams.map((exam, index) => {
            const done = exam.status === "done";
            const due = dueLabel(exam.dueAt, now, t, language);
            return (
              <Pressable
                key={exam.id}
                onPress={() => navigation.navigate("Exam", { id: exam.id })}
                accessibilityRole="button"
                accessibilityLabel={exam.title}
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.rowPressed]}
              >
                <IconTile icon={done ? "ribbon-outline" : "document-text-outline"} tone={done ? "teal" : "blue"} size={40} />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {exam.title}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[
                      exam.courseName,
                      exam.questionsCount ? t("questionsCount", { count: exam.questionsCount }) : null,
                      exam.durationMin ? t("minutesCount", { count: exam.durationMin }) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
                {done ? (
                  <Text style={[styles.score, { color: colors.teal }]}>{exam.score ?? t("passed")}</Text>
                ) : (
                  <Text style={[styles.rowEnd, due.tone === "red" && { color: colors.red }]} numberOfLines={1}>
                    {due.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <SectionTitle title={t("dz_myLists")} />
      {vocab.loading ? <Skeleton height={72} /> : null}
      {!vocab.loading && !vocab.lists.length ? (
        <EmptyState icon="book-outline" title={t("dz_noWordLists")} />
      ) : null}
      {vocab.lists.map((list) => {
        const total = Number(list.word_count) || 0;
        const learned = Number(list.learned_count) || 0;
        return (
          <Card
            key={list.id}
            onPress={() => navigation.navigate("Vocab", { listId: list.id, title: list.title })}
            accessibilityLabel={list.title}
            style={styles.listCard}
          >
            <View style={styles.listHead}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {list.title}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {[list.course_name || list.group_name, list.level, t("dz_wordsShort", { count: total })]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>
            {total ? (
              <>
                <ProgressBar value={learned / total} color={colors.teal} height={6} />
                <Text style={styles.listMeta}>{t("dz_learnedOf", { learned, total })}</Text>
              </>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  hero: {
    backgroundColor: c.brandSurface,
    borderRadius: radius.xxl,
    padding: space[5],
    paddingBottom: space[6],
    gap: space[2],
    overflow: "hidden",
  },
  heroPattern: { position: "absolute", right: -70, top: -70 },
  heroBand: { position: "absolute", left: space[5], bottom: 6 },
  heroHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  heroKicker: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.8)", letterSpacing: 0.3 },
  heroTitle: { fontSize: 26, lineHeight: 32, fontFamily: "Inter_700Bold", color: c.onPrimary, fontVariant: ["tabular-nums"] },
  heroBody: { ...type.bodySmall, color: "rgba(255,255,255,0.8)", marginBottom: space[2] },
  muted: { ...type.bodySmall, color: c.textSecondary },
  list: {
    backgroundColor: c.surface,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: 64 },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  rowPressed: { backgroundColor: c.softGray },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary, marginTop: 2 },
  rowEnd: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textSecondary, maxWidth: 110, textAlign: "right" },
  score: { ...type.h3, fontFamily: "Inter_700Bold", fontVariant: ["tabular-nums"] },
  listCard: { gap: space[3] },
  selfTest: { flexDirection: "row", alignItems: "center", gap: space[3] },
  listHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  listMeta: { ...type.caption, color: c.textSecondary },
});
