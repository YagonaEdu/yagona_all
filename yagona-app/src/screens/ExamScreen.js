import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { api } from "../api";
import { Card, DemoNote, EmptyState, Field, IconTile, ListRow, Notice, PrimaryButton, ProgressBar, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { formatClock, formatLongDate } from "../home/formatters";
import { useExamGuard } from "../components/examGuard";
import { showToast } from "../components/Toast";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Exam flow: intro → one question per screen with a timer → result.
// Real word tests run on the server (vocab app): it hands out the questions,
// keeps the timer, saves every answer and grades at the end. The offline demo
// keeps its own local questions.
export default function ExamScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { exams, examsDemo } = useStudy();
  const exam = exams.find((item) => item.id === route.params?.id);

  if (!exam) {
    return (
      <Screen title={t("exam")} onBack={navigation.goBack}>
        <EmptyState icon="ribbon-outline" title={t("noExams")} />
      </Screen>
    );
  }
  if (exam.live) return <LiveExam exam={exam} navigation={navigation} />;
  return <DemoExam exam={exam} demo={examsDemo} navigation={navigation} />;
}

/* ------------------------------------------------------------------ */
/* Real exam (server)                                                  */
/* ------------------------------------------------------------------ */

const TYPING_SAVE_DELAY = 600;

function instruction(question, t) {
  const toTerm = question.direction === "translation_to_term";
  if (question.question_type === "choice") return toTerm ? t("chooseWord") : t("chooseTranslation");
  return toTerm ? t("writeWord") : t("writeTranslation");
}

function LiveExam({ exam, navigation }) {
  const { t } = useLanguage();
  const { reload } = useStudy();
  const [stage, setStage] = useState("intro"); // intro | loading | run | result | error
  const [attempt, setAttempt] = useState(null);
  const [error, setError] = useState("");

  const open = useCallback(
    async (loader) => {
      setStage("loading");
      setError("");
      try {
        const data = await loader();
        setAttempt(data);
        setStage(data.status === "in_progress" ? "run" : "result");
        if (data.status !== "in_progress") reload();
      } catch (err) {
        setError(err?.message === "NETWORK_TIMEOUT" ? t("examLoadError") : err?.message || t("examLoadError"));
        setStage("error");
      }
    },
    [reload, t],
  );

  const start = () =>
    open(() =>
      exam.inProgressAttempt
        ? api.get(`/vocab-attempts/${exam.inProgressAttempt}`)
        : api.post(`/vocab-exams/${exam.id}/start`),
    );
  const showLast = () => open(() => api.get(`/vocab-attempts/${exam.lastAttempt.id}`));

  if (stage === "loading") {
    return (
      <Screen title={t("exam")} onBack={navigation.goBack}>
        <ActivityIndicator style={{ marginTop: space[12] }} />
      </Screen>
    );
  }
  if (stage === "run" && attempt) {
    return (
      <LiveRun
        attempt={attempt}
        onLeave={navigation.goBack}
        onFinished={(data) => {
          setAttempt(data);
          setStage("result");
          reload();
        }}
      />
    );
  }
  if (stage === "result" && attempt) {
    return <LiveResult attempt={attempt} onClose={navigation.goBack} />;
  }
  return (
    <LiveIntro
      exam={exam}
      error={stage === "error" ? error : ""}
      onBack={navigation.goBack}
      onStart={start}
      onShowLast={showLast}
    />
  );
}

function LiveIntro({ exam, error, onBack, onStart, onShowLast }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const resume = Boolean(exam.inProgressAttempt);
  let blocked = "";
  if (!resume) {
    if (exam.state === "upcoming" && exam.opensAt) {
      blocked = t("examOpensAt", { date: `${formatLongDate(exam.opensAt, language)} · ${formatClock(exam.opensAt)}` });
    } else if (exam.state === "closed") blocked = t("examClosed");
    else if (!exam.canStart) blocked = t("noAttemptsLeft");
  }
  const last = exam.lastAttempt;
  return (
    <Screen
      title={t("exam")}
      onBack={onBack}
      footer={
        blocked ? null : (
          <PrimaryButton title={resume ? t("continueExam") : t("startExam")} icon="play" onPress={onStart} />
        )
      }
    >
      <View style={styles.hero}>
        <IconTile icon="ribbon-outline" tone="amber" size={64} />
        <Text style={styles.heroTitle}>{exam.title}</Text>
        {exam.courseName ? <Text style={styles.heroSub}>{exam.courseName}</Text> : null}
      </View>
      <Notice>{error}</Notice>
      <Card>
        <ListRow icon="help-circle-outline" title={t("questionsCount", { count: exam.questionsCount })} right={null} />
        <ListRow icon="timer-outline" title={t("minutesCount", { count: exam.durationMin })} right={null} />
        <ListRow
          icon="repeat-outline"
          title={
            exam.attemptsAllowed
              ? t("attemptsInfo", { used: exam.attemptsUsed, allowed: exam.attemptsAllowed })
              : t("attemptsUnlimited")
          }
          right={null}
        />
        <ListRow
          icon="flag-outline"
          title={t("passScoreInfo", { score: exam.passScore })}
          right={null}
          last={!exam.dueAt}
        />
        {exam.dueAt ? (
          <ListRow
            icon="calendar-outline"
            tone="amber"
            title={t("availableUntil")}
            subtitle={`${formatLongDate(exam.dueAt, language)} · ${formatClock(exam.dueAt)}`}
            right={null}
            last
          />
        ) : null}
      </Card>
      {last ? (
        <Card style={styles.lastCard}>
          <Text style={styles.heroSub}>{t("lastAttemptTitle")}</Text>
          <Text style={[styles.lastScore, last.score_percent >= exam.passScore ? styles.good : styles.weak]}>
            {last.score_percent ?? 0}%
          </Text>
          <Text style={styles.heroSub}>{t("correctOf", { correct: last.correct_count, total: last.total })}</Text>
          <PrimaryButton title={t("viewReview")} variant="outline" icon="list-outline" onPress={onShowLast} />
        </Card>
      ) : null}
      {blocked ? (
        <Card style={styles.rules}>
          <Text style={styles.rulesTitle}>{blocked}</Text>
        </Card>
      ) : (
        <Card style={styles.rules}>
          <Text style={styles.rulesTitle}>{resume ? t("continueExam") : t("examRules")}</Text>
          <Text style={styles.rulesBody}>{resume ? t("examInProgress") : t("examRulesBody")}</Text>
        </Card>
      )}
    </Screen>
  );
}

function LiveRun({ attempt, onLeave, onFinished }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  useExamGuard("exam");
  const questions = attempt.questions || [];
  const [index, setIndex] = useState(() => {
    const firstOpen = questions.findIndex((q) => !(q.given_answer || "").trim());
    return firstOpen === -1 ? 0 : firstOpen;
  });
  const [answers, setAnswers] = useState(() => Object.fromEntries(questions.map((q) => [q.id, q.given_answer || ""])));
  const [remaining, setRemaining] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const offset = useRef(new Date(attempt.server_now).getTime() - Date.now());
  const timers = useRef({});
  const inflight = useRef(new Set());
  const finished = useRef(false);

  const finish = useCallback(
    async ({ timeUp = false } = {}) => {
      if (finished.current) return;
      finished.current = true;
      setFinishing(true);
      Object.values(timers.current).forEach(clearTimeout);
      await Promise.allSettled([...inflight.current]);
      if (timeUp) showToast(t("examTimeUp"));
      try {
        onFinished(await api.post(`/vocab-attempts/${attempt.id}/finish`));
      } catch {
        // Already finished or expired on the server: read the outcome.
        try {
          onFinished(await api.get(`/vocab-attempts/${attempt.id}`));
        } catch {
          finished.current = false;
          setFinishing(false);
          showToast(t("examLoadError"), "error");
        }
      }
    },
    [attempt.id, onFinished, t],
  );

  // Timer from the server's deadline, corrected for the phone's clock.
  useEffect(() => {
    const deadline = new Date(attempt.deadline_at).getTime();
    const tick = () => {
      const left = deadline - (Date.now() + offset.current);
      setRemaining(left);
      if (left <= 0) finish({ timeUp: true });
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [attempt.deadline_at, finish]);

  const persist = useCallback(
    (questionId, value) => {
      const request = api
        .put(`/vocab-attempts/${attempt.id}/answers/${questionId}`, { given_answer: value })
        .catch((err) => {
          if (err?.status === 409) finish({ timeUp: true });
          else showToast(t("examSaveError"), "error");
        })
        .finally(() => inflight.current.delete(request));
      inflight.current.add(request);
    },
    [attempt.id, finish, t],
  );

  const setAnswer = (question, value, immediate) => {
    setAnswers((state) => ({ ...state, [question.id]: value }));
    clearTimeout(timers.current[question.id]);
    if (immediate) {
      persist(question.id, value);
      return;
    }
    timers.current[question.id] = setTimeout(() => {
      delete timers.current[question.id];
      persist(question.id, value);
    }, TYPING_SAVE_DELAY);
  };

  const flush = (question) => {
    if (!question || !timers.current[question.id]) return;
    clearTimeout(timers.current[question.id]);
    delete timers.current[question.id];
    persist(question.id, answers[question.id] || "");
  };

  const question = questions[index];
  const last = index === questions.length - 1;
  const unanswered = questions.filter((q) => !(answers[q.id] || "").trim()).length;

  const askFinish = () => {
    flush(question);
    if (!unanswered) {
      finish();
      return;
    }
    Alert.alert(t("finish"), t("unansweredLeft", { count: unanswered }), [
      { text: t("stayInExam"), style: "cancel" },
      { text: t("finish"), style: "destructive", onPress: () => finish() },
    ]);
  };

  const askLeave = () => {
    flush(question);
    Alert.alert(t("examLeaveTitle"), t("examLeaveBody"), [
      { text: t("stayInExam"), style: "cancel" },
      { text: t("leaveExam"), onPress: onLeave },
    ]);
  };

  const seconds = Math.max(0, Math.ceil((remaining ?? 0) / 1000));
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const urgent = remaining != null && remaining <= 60000;

  if (!question) {
    return (
      <Screen title={t("exam")} onBack={onLeave}>
        <EmptyState icon="ribbon-outline" title={t("noExams")} />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("questionOf", { n: index + 1, total: questions.length })}
      onBack={askLeave}
      right={
        <View style={[styles.timer, urgent && styles.timerUrgent]}>
          <Ionicons name="timer-outline" size={16} color={urgent ? colors.error : colors.amber} />
          <Text style={[styles.timerText, urgent && styles.timerTextUrgent]}>{remaining == null ? "--:--" : clock}</Text>
        </View>
      }
      footer={
        <View style={styles.footerRow}>
          {index > 0 ? (
            <View style={styles.footerBack}>
              <PrimaryButton
                title={t("prevQuestion")}
                variant="outline"
                onPress={() => {
                  flush(question);
                  setIndex(index - 1);
                }}
              />
            </View>
          ) : null}
          <View style={styles.footerMain}>
            <PrimaryButton
              title={last ? t("finish") : t("next")}
              busy={finishing}
              onPress={() => {
                if (last) {
                  askFinish();
                } else {
                  flush(question);
                  setIndex(index + 1);
                }
              }}
            />
          </View>
        </View>
      }
    >
      <ProgressBar value={(index + 1) / questions.length} />
      <Text style={styles.instruction}>{instruction(question, t)}</Text>
      <Text style={styles.question}>{question.prompt}</Text>
      {question.question_type === "choice" ? (
        <View style={styles.options}>
          {question.options.map((option, i) => {
            const active = answers[question.id] === option;
            return (
              <Pressable
                key={`${question.id}-${option}`}
                onPress={() => setAnswer(question, option, true)}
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
      ) : (
        <Field
          key={question.id}
          value={answers[question.id] || ""}
          onChangeText={(value) => setAnswer(question, value, false)}
          placeholder={t("typeAnswerHere")}
          returnKeyType={last ? "done" : "next"}
          onSubmitEditing={() => {
            if (last) askFinish();
            else {
              flush(question);
              setIndex(index + 1);
            }
          }}
          noPaste
        />
      )}
    </Screen>
  );
}

function LiveResult({ attempt, onClose }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const score = attempt.score_percent ?? 0;
  const good = attempt.passed ?? score >= (attempt.pass_score ?? 70);
  const review = attempt.review || [];
  return (
    <Screen title={t("result")} onBack={onClose} footer={<PrimaryButton title={t("done")} onPress={onClose} />}>
      <View style={[styles.resultCard, { backgroundColor: good ? colors.teal : colors.amber }]}>
        <Text style={styles.resultScore}>{score}%</Text>
        <Text style={styles.resultLabel}>{good ? t("examPassed") : t("examTryAgain")}</Text>
        <Text style={styles.resultSub}>{t("correctOf", { correct: attempt.correct_count ?? 0, total: attempt.total ?? 0 })}</Text>
      </View>
      {review.length ? (
        <>
          <Text style={styles.sectionTitle}>{t("reviewTitle")}</Text>
          <Card>
            {review.map((row, i) => (
              <ListRow
                key={row.id}
                icon={row.is_correct ? "checkmark-circle-outline" : "close-circle-outline"}
                tone={row.is_correct ? "teal" : "red"}
                title={row.prompt}
                subtitle={
                  row.is_correct
                    ? row.given_answer
                    : `${row.given_answer ? t("yourAnswerWas", { answer: row.given_answer }) : t("noAnswerGiven")}\n${t("correctAnswer", { answer: row.expected })}`
                }
                right={null}
                last={i === review.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Offline demo (local questions, as before)                           */
/* ------------------------------------------------------------------ */

function DemoExam({ exam, demo, navigation }) {
  const [stage, setStage] = useState("intro");
  const [answers, setAnswers] = useState([]);
  useExamGuard("exam", stage === "run");

  if (stage === "run") {
    return (
      <DemoQuestion
        exam={exam}
        onExit={() => setStage("intro")}
        onFinish={(list) => {
          setAnswers(list);
          setStage("result");
        }}
      />
    );
  }
  if (stage === "result") return <DemoResult exam={exam} answers={answers} onClose={navigation.goBack} />;
  return <DemoIntro exam={exam} demo={demo} onBack={navigation.goBack} onStart={() => setStage("run")} />;
}

function DemoIntro({ exam, demo, onBack, onStart }) {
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
          subtitle={exam.dueAt ? `${formatLongDate(exam.dueAt, language)} · ${formatClock(exam.dueAt)}` : ""}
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

function DemoQuestion({ exam, onExit, onFinish }) {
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

function DemoResult({ exam, answers, onClose }) {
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
  lastCard: { alignItems: "center", gap: space[2] },
  lastScore: { fontSize: 40, lineHeight: 46, fontFamily: "Inter_700Bold" },
  good: { color: c.teal },
  weak: { color: c.amber },
  timer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.softAmber,
  },
  timerUrgent: { backgroundColor: c.softRed },
  timerText: { fontSize: 14, fontFamily: "Inter_700Bold", color: c.amber, fontVariant: ["tabular-nums"] },
  timerTextUrgent: { color: c.error },
  instruction: { ...type.caption, color: c.textSecondary, marginTop: space[2], textTransform: "uppercase", letterSpacing: 0.4 },
  question: { ...type.h2, color: c.textPrimary },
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
  footerRow: { flexDirection: "row", gap: space[3] },
  footerBack: { flex: 1 },
  footerMain: { flex: 2 },
  sectionTitle: { ...type.h3, color: c.textPrimary },
  resultCard: { alignItems: "center", padding: space[6], borderRadius: radius.xxl, gap: space[1] },
  resultScore: { fontSize: 64, lineHeight: 72, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  resultLabel: { ...type.h2, color: "#FFFFFF" },
  resultSub: { ...type.bodySmall, color: "rgba(255,255,255,0.9)" },
});
