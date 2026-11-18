// A self-test, one question per screen, no timer. Every answer is checked
// right away and explained; the test can be left and continued any time.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { api } from "../api";
import { Card, EmptyState, Field, Notice, PrimaryButton, ProgressBar, Screen } from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

const AI_TIMEOUT = 60000;

function instruction(question, t) {
  if (question.question_type === "choice") return t("st_choose");
  if (question.question_type === "sentence") return t("st_writeSentence");
  if (question.question_type === "short") return t("st_writeShort");
  return t("st_type");
}

function firstOpen(test) {
  const index = (test?.questions || []).findIndex((q) => !q.answered_at);
  return index === -1 ? 0 : index;
}

export default function SelfTestRunScreen({ navigation, route }) {
  const { t } = useLanguage();
  const initial = route.params?.initial || null;
  const [test, setTest] = useState(initial);
  const [error, setError] = useState("");
  const [index, setIndex] = useState(() => firstOpen(initial));

  useEffect(() => {
    if (initial) return;
    api
      .get(`/self-tests/${route.params.id}`)
      .then((data) => {
        setTest(data);
        setIndex(firstOpen(data));
      })
      .catch(() => setError(t("st_loadError")));
  }, [initial, route.params?.id, t]);

  if (!test) {
    return (
      <Screen title={t("st_title")} onBack={navigation.goBack}>
        {error ? <Notice>{error}</Notice> : <ActivityIndicator style={{ marginTop: space[12] }} />}
      </Screen>
    );
  }
  if (test.status === "finished") {
    return <Result test={test} onClose={navigation.goBack} onAgain={() => navigation.navigate("SelfTests")} />;
  }
  if (!test.questions?.length) {
    return (
      <Screen title={t("st_title")} onBack={navigation.goBack}>
        <EmptyState icon="school-outline" title={t("st_noHistory")} />
      </Screen>
    );
  }
  return (
    <Question
      test={test}
      index={index}
      onBack={navigation.goBack}
      onAnswered={(question) =>
        setTest((current) => ({
          ...current,
          questions: current.questions.map((item) => (item.id === question.id ? question : item)),
        }))
      }
      onNext={() => setIndex((value) => Math.min(value + 1, test.questions.length - 1))}
      onFinished={setTest}
    />
  );
}

function Question({ test, index, onBack, onAnswered, onNext, onFinished }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const question = test.questions[index];
  const last = index === test.questions.length - 1;
  const answered = Boolean(question.answered_at);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft("");
    setError("");
  }, [question.id]);

  const send = async (value) => {
    if (busy || answered || !String(value).trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await api.put(
        `/self-tests/${test.id}/answers/${question.id}`,
        { given_answer: value, language },
        { timeout: AI_TIMEOUT },
      );
      onAnswered(updated);
    } catch (err) {
      setError(err?.message === "NETWORK_TIMEOUT" ? t("st_loadError") : err?.message || t("st_loadError"));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    try {
      onFinished(await api.post(`/self-tests/${test.id}/finish`));
    } catch {
      setError(t("st_loadError"));
      setBusy(false);
    }
  };

  const textual = question.question_type !== "choice";
  let footer = null;
  if (answered) {
    footer = <PrimaryButton title={last ? t("finish") : t("next")} busy={busy} onPress={last ? finish : onNext} />;
  } else if (textual) {
    footer = <PrimaryButton title={t("st_check")} busy={busy} disabled={!draft.trim()} onPress={() => send(draft)} />;
  }

  return (
    <Screen title={t("questionOf", { n: index + 1, total: test.questions.length })} onBack={onBack} footer={footer}>
      <ProgressBar value={(index + 1) / test.questions.length} />
      {test.is_demo ? <Text style={styles.demo}>{t("st_demoNote")}</Text> : null}
      <Text style={styles.instruction}>{instruction(question, t)}</Text>
      <Text style={styles.prompt}>{question.prompt}</Text>

      {question.question_type === "choice" ? (
        <View style={styles.options}>
          {question.options.map((option, i) => {
            const chosen = question.given_answer === option;
            const right = answered && option === question.expected;
            const wrong = answered && chosen && !right;
            return (
              <Pressable
                key={`${question.id}-${option}`}
                disabled={answered || busy}
                onPress={() => send(option)}
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen, disabled: answered }}
                style={[styles.option, right && styles.optionRight, wrong && styles.optionWrong]}
              >
                <View style={[styles.letter, right && styles.letterRight, wrong && styles.letterWrong]}>
                  {right || wrong ? (
                    <Ionicons name={right ? "checkmark" : "close"} size={18} color={colors.onPrimary} />
                  ) : (
                    <Text style={styles.letterText}>{"ABCD"[i]}</Text>
                  )}
                </View>
                <Text style={styles.optionText}>{option}</Text>
              </Pressable>
            );
          })}
          {busy && !answered ? <ActivityIndicator /> : null}
        </View>
      ) : answered ? (
        <Card>
          <Text style={styles.given}>{question.given_answer}</Text>
        </Card>
      ) : (
        <Field
          key={question.id}
          value={draft}
          onChangeText={setDraft}
          placeholder={t("typeAnswerHere")}
          multiline={question.question_type !== "typing"}
          returnKeyType="done"
          onSubmitEditing={() => send(draft)}
          editable={!busy}
        />
      )}

      <Notice>{error}</Notice>
      {answered ? <Verdict question={question} /> : null}
    </Screen>
  );
}

function Verdict({ question }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const ok = question.is_correct;
  const extra = (question.feedback || "").trim();
  // Choice/typing feedback only repeats the verdict; sentence/short feedback is the AI's own words.
  const showFeedback = extra && (question.question_type === "sentence" || question.question_type === "short");
  const expected = (question.expected || "").trim();
  const showExpected =
    !ok && expected && question.question_type !== "sentence" &&
    !(showFeedback && extra.toLowerCase().includes(expected.toLowerCase()));
  return (
    <View style={[styles.verdict, { backgroundColor: ok ? colors.softTeal : colors.softRed }]}>
      <View style={styles.verdictHead}>
        <Ionicons
          name={ok ? "checkmark-circle" : "close-circle"}
          size={22}
          color={ok ? colors.teal : colors.error}
        />
        <Text style={[styles.verdictTitle, { color: ok ? colors.teal : colors.error }]}>
          {ok ? t("st_correct") : t("st_wrong")}
        </Text>
      </View>
      {showExpected ? (
        <Text style={styles.verdictBody}>{t("st_rightAnswer", { answer: expected })}</Text>
      ) : null}
      {showFeedback ? <Text style={styles.verdictBody}>{extra}</Text> : null}
      {question.explanation ? <Text style={styles.explanation}>{question.explanation}</Text> : null}
    </View>
  );
}

function Result({ test, onClose, onAgain }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const score = test.score_percent ?? 0;
  const good = score >= 70;
  return (
    <Screen
      title={t("result")}
      onBack={onClose}
      footer={<PrimaryButton title={t("st_again")} icon="refresh" onPress={onAgain} />}
    >
      <View style={[styles.resultCard, { backgroundColor: good ? colors.teal : colors.amber }]}>
        <Text style={styles.resultScore}>{score}%</Text>
        <Text style={styles.resultLabel}>{test.source_title}</Text>
        <Text style={styles.resultSub}>{t("correctOf", { correct: test.correct_count ?? 0, total: test.total ?? 0 })}</Text>
      </View>
      <Text style={styles.sectionTitle}>{t("reviewTitle")}</Text>
      <Card>
        {test.questions.map((q, i) => (
          <View key={q.id} style={[styles.review, i > 0 && styles.reviewDivider]}>
            <Ionicons
              name={q.is_correct ? "checkmark-circle" : "close-circle"}
              size={22}
              color={q.is_correct ? colors.teal : colors.error}
            />
            <View style={styles.flex}>
              <Text style={styles.reviewTitle}>{q.prompt}</Text>
              <Text style={styles.reviewLine}>
                {q.given_answer ? t("yourAnswerWas", { answer: q.given_answer }) : t("noAnswerGiven")}
              </Text>
              {!q.is_correct && q.expected && q.question_type !== "sentence" ? (
                <Text style={[styles.reviewLine, { color: colors.teal }]}>
                  {t("st_rightAnswer", { answer: q.expected })}
                </Text>
              ) : null}
              {!q.is_correct &&
              q.feedback &&
              (q.question_type === "sentence" ||
                (q.question_type === "short" &&
                  !q.feedback.toLowerCase().includes((q.expected || "").trim().toLowerCase()))) ? (
                <Text style={styles.reviewLine}>{q.feedback}</Text>
              ) : null}
              {q.explanation ? <Text style={styles.explanation}>{q.explanation}</Text> : null}
            </View>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

const makeStyles = (c) => ({
  demo: { ...type.caption, color: c.textSecondary },
  instruction: { ...type.caption, color: c.textSecondary, marginTop: space[2], textTransform: "uppercase", letterSpacing: 0.4 },
  prompt: { ...type.h2, color: c.textPrimary },
  options: { gap: space[3] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  optionRight: { borderColor: c.teal, backgroundColor: c.softTeal },
  optionWrong: { borderColor: c.error, backgroundColor: c.softRed },
  letter: { width: 32, height: 32, borderRadius: 10, backgroundColor: c.softGray, alignItems: "center", justifyContent: "center" },
  letterRight: { backgroundColor: c.teal },
  letterWrong: { backgroundColor: c.error },
  letterText: { fontFamily: "Inter_700Bold", color: c.textSecondary },
  optionText: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  given: { ...type.body, color: c.textPrimary },
  verdict: { borderRadius: radius.l, padding: space[4], gap: space[2] },
  verdictHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  verdictTitle: { ...type.h3 },
  verdictBody: { ...type.body, color: c.textPrimary },
  explanation: { ...type.bodySmall, color: c.textSecondary },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  review: { flexDirection: "row", alignItems: "flex-start", gap: space[3], paddingVertical: space[3] },
  reviewDivider: { borderTopWidth: 1, borderTopColor: c.border },
  reviewTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  reviewLine: { ...type.bodySmall, color: c.textSecondary },
  sectionTitle: { ...type.h3, color: c.textPrimary },
  resultCard: { alignItems: "center", padding: space[6], borderRadius: radius.xxl, gap: space[1] },
  resultScore: { fontSize: 64, lineHeight: 72, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  resultLabel: { ...type.h3, color: "#FFFFFF", textAlign: "center" },
  resultSub: { ...type.bodySmall, color: "rgba(255,255,255,0.9)" },
});
