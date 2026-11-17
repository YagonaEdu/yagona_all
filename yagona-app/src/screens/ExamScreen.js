import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, DemoNote, EmptyState, IconTile, ListRow, PrimaryButton, ProgressBar, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { formatClock, formatLongDate } from "../home/formatters";
import { useExamGuard } from "../components/examGuard";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Exam flow: intro → one question per screen with a timer → result.
export default function ExamScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { exams, examsDemo } = useStudy();
  const exam = exams.find((item) => item.id === route.params?.id);
  useExamGuard("exam");
  const [stage, setStage] = useState("intro");
  const [answers, setAnswers] = useState([]);

  if (!exam) {
    return (
      <Screen title={t("exam")} onBack={navigation.goBack}>
        <EmptyState icon="ribbon-outline" title={t("noExams")} />
      </Screen>
    );
  }

  if (stage === "run") {
    return (
      <Question
        exam={exam}
        onExit={() => setStage("intro")}
        onFinish={(list) => {
          setAnswers(list);
          setStage("result");
        }}
      />
    );
  }

  if (stage === "result") return <Result exam={exam} answers={answers} onClose={navigation.goBack} />;

  return <Intro exam={exam} demo={examsDemo} onBack={navigation.goBack} onStart={() => setStage("run")} />;
}

function Intro({ exam, demo, onBack, onStart }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const canStart = exam.status !== "done" && exam.questions.length > 0;
  return (
    <Screen
      title={t("exam")}
      onBack={onBack}
      footer={canStart ? <PrimaryButton title={t("startExam")} icon="play" onPress={onStart} /> : null}
    >
      {demo ? <DemoNote /> : null}
      <View style={styles.hero}>
        <IconTile icon="ribbon-outline" tone="amber" size={64} />
        <Text style={styles.heroTitle}>{exam.title}</Text>
        <Text style={styles.heroSub}>{exam.courseName}</Text>
      </View>
      <Card>
        <ListRow icon="help-circle-outline" title={t("questionsCount", { count: exam.questionsCount })} right={null} />
        <ListRow icon="timer-outline" title={t("minutesCount", { count: exam.durationMin })} right={null} />
        <ListRow
          icon="calendar-outline"
          tone="amber"
          title={t("availableUntil")}
          subtitle={`${formatLongDate(exam.dueAt, language)} · ${formatClock(exam.dueAt)}`}
          right={null}
          last
        />
      </Card>
      {exam.status === "done" ? (
        <Card style={styles.doneCard}>
          <Text style={styles.doneScore}>{exam.score}</Text>
          <Text style={styles.heroSub}>{t("yourResult")}</Text>
        </Card>
      ) : (
        <Card style={styles.rules}>
          <Text style={styles.rulesTitle}>{t("examRules")}</Text>
          <Text style={styles.rulesBody}>{t("examRulesBody")}</Text>
        </Card>
      )}
    </Screen>
  );
}

function Question({ exam, onExit, onFinish }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [left, setLeft] = useState(exam.durationMin * 60);
  const question = exam.questions[index];
  const chosen = answers[index];
  const last = index === exam.questions.length - 1;

  useEffect(() => {
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (left === 0) onFinish(answers);
  }, [left, answers, onFinish]);

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <Screen
      title={t("questionOf", { n: index + 1, total: exam.questions.length })}
      onBack={onExit}
      right={
        <View style={styles.timer}>
          <Ionicons name="timer-outline" size={16} color={colors.amber} />
          <Text style={styles.timerText}>
            {mm}:{ss}
          </Text>
        </View>
      }
      footer={
        <PrimaryButton
          title={last ? t("finish") : t("next")}
          disabled={chosen == null}
          onPress={() => (last ? onFinish(answers) : setIndex(index + 1))}
        />
      }
    >
      <ProgressBar value={(index + 1) / exam.questions.length} />
      <Text style={styles.question}>{question.text}</Text>
      <View style={styles.options}>
        {question.options.map((option, i) => {
          const active = chosen === i;
          return (
            <Pressable
              key={option}
              onPress={() => {
                const next = [...answers];
                next[index] = i;
                setAnswers(next);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={[styles.option, active && styles.optionOn]}
            >
              <View style={[styles.letter, active && styles.letterOn]}>
                <Text style={[styles.letterText, active && styles.letterTextOn]}>{"ABCD"[i]}</Text>
              </View>
              <Text style={styles.optionText}>{option}</Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

function Result({ exam, answers, onClose }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const correct = exam.questions.filter((q, i) => answers[i] === q.correct).length;
  const score = Math.round((correct / exam.questions.length) * 100);
  const good = score >= 60;
  return (
    <Screen title={t("result")} onBack={onClose} footer={<PrimaryButton title={t("done")} onPress={onClose} />}>
      <View style={[styles.resultCard, { backgroundColor: good ? colors.teal : colors.amber }]}>
        <Text style={styles.resultScore}>{score}</Text>
        <Text style={styles.resultLabel}>{good ? t("examPassed") : t("examTryAgain")}</Text>
        <Text style={styles.resultSub}>{t("correctOf", { correct, total: exam.questions.length })}</Text>
      </View>
      <Card>
        {exam.questions.map((q, i) => {
          const ok = answers[i] === q.correct;
          return (
            <ListRow
              key={q.text}
              icon={ok ? "checkmark-circle-outline" : "close-circle-outline"}
              tone={ok ? "teal" : "red"}
              title={q.text}
              subtitle={ok ? q.options[q.correct] : t("correctAnswer", { answer: q.options[q.correct] })}
              right={null}
              last={i === exam.questions.length - 1}
            />
          );
        })}
      </Card>
    </Screen>
  );
}

const makeStyles = (c) => ({
  hero: { alignItems: "center", gap: space[2], paddingVertical: space[4] },
  heroTitle: { ...type.h1, color: c.textPrimary, textAlign: "center" },
  heroSub: { ...type.bodySmall, color: c.textSecondary, textAlign: "center" },
  rules: { gap: space[2], backgroundColor: c.softBlue },
  rulesTitle: { ...type.h3, color: c.textPrimary },
  rulesBody: { ...type.bodySmall, color: c.textSecondary },
  doneCard: { alignItems: "center", gap: space[1] },
  doneScore: { fontSize: 48, fontFamily: "Inter_700Bold", color: c.teal },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.softAmber,
  },
  timerText: { fontSize: 14, fontFamily: "Inter_700Bold", color: c.amber },
  question: { ...type.h2, color: c.textPrimary, marginTop: space[2] },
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
  optionOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  letter: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: c.softGray,
    alignItems: "center",
    justifyContent: "center",
  },
  letterOn: { backgroundColor: c.blue },
  letterText: { fontFamily: "Inter_700Bold", color: c.textSecondary },
  letterTextOn: { color: c.onPrimary },
  optionText: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  resultCard: { alignItems: "center", padding: space[6], borderRadius: radius.xxl, gap: space[1] },
  resultScore: { fontSize: 64, lineHeight: 72, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  resultLabel: { ...type.h2, color: "#FFFFFF" },
  resultSub: { ...type.bodySmall, color: "rgba(255,255,255,0.9)" },
});
