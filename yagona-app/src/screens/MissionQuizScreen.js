import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BottomSheet, EmptyState, IconButton, IconTile, Pill, PrimaryButton, Screen } from "../components/ui";
import { FadeIn, FloatUp, PopIn, PressableScale, useShake } from "../components/motion";
import { QUIZ_STARS, useStudy } from "../data/StudyProvider";
import { useExamGuard } from "../components/examGuard";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { COLUMN } from "../layout";

// Figma 4.14 «Миссия · шаг 2 из 4» and 4.15 «Подсказка без ответа»:
// warm-up questions with instant feedback and a hint that guides but never
// gives the answer away.
export default function MissionQuizScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { assignments, missionStep, advanceMission, addStars } = useStudy();
  const item = assignments.find((row) => row.id === route.params?.id);
  useExamGuard("quiz");
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [solved, setSolved] = useState(false);
  const [hintOpen, setHintOpen] = useState(false);
  const [earned, setEarned] = useState(0);
  // Correct answers on the first try in a row; a miss resets it.
  const [combo, setCombo] = useState(0);
  const [shakeStyle, shake] = useShake();

  const mission = item?.mission;
  const stepIndex = mission ? missionStep(item) : 0;
  const step = mission?.steps[stepIndex];
  if (!step || step.kind !== "quiz") {
    return (
      <Screen title={t("assignment")} onBack={navigation.goBack}>
        <EmptyState icon="document-outline" title={t("assignmentNotFound")} />
      </Screen>
    );
  }

  const question = step.questions[index];
  const last = index === step.questions.length - 1;

  function pick(option) {
    if (solved) return;
    setPicked(option);
    if (option === question.answer) {
      setSolved(true);
      addStars(QUIZ_STARS);
      setEarned((n) => n + 1);
      setCombo((n) => (picked == null ? n + 1 : 0));
    } else {
      shake();
      setCombo(0);
    }
  }

  function next() {
    if (!last) {
      setIndex(index + 1);
      setPicked(null);
      setSolved(false);
      return;
    }
    advanceMission(item.id, mission.startStep);
    navigation.goBack();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.top}>
        <IconButton icon="close" label={t("close")} onPress={navigation.goBack} />
        <View style={styles.segments}>
          {mission.steps.map((s, i) => (
            <View
              key={s.title}
              style={[
                styles.segment,
                i < stepIndex && { backgroundColor: colors.teal },
                i === stepIndex && { backgroundColor: colors.blue },
              ]}
            />
          ))}
        </View>
        <Text style={styles.counter}>
          {stepIndex + 1}/{mission.steps.length}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <FadeIn key={index} style={styles.questionBlock}>
        <View style={styles.titleRow}>
          <Text style={[styles.kicker, styles.flex]}>{t("warmupQuestion", { n: index + 1, total: step.questions.length })}</Text>
          {combo >= 2 ? (
            <PopIn key={combo}>
              <Pill label={`🔥 ${t("comboStreak", { count: combo })}`} tone="amber" dot={false} />
            </PopIn>
          ) : null}
        </View>
        <Text style={styles.title}>{t("chooseCorrect")}</Text>

        <View style={styles.questionCard}>
          <Text style={styles.question}>{question.text}</Text>
          {question.translation ? <Text style={styles.translation}>{question.translation}</Text> : null}
        </View>

        {question.options.map((option, i) => {
          const right = solved && i === question.answer;
          const wrong = picked === i && i !== question.answer;
          return (
            <Animated.View key={option} style={wrong ? shakeStyle : null}>
            <PressableScale
              onPress={() => pick(i)}
              accessibilityRole="button"
              accessibilityLabel={option}
              style={({ pressed }) => [
                styles.option,
                right && styles.optionRight,
                wrong && styles.optionWrong,
                pressed && !solved && styles.pressed,
              ]}
            >
              <Text style={[styles.optionText, right && { color: colors.teal }, wrong && { color: colors.amber }]}>
                {option}
              </Text>
              {right ? (
                <PopIn>
                  <Ionicons name="checkmark" size={20} color={colors.teal} />
                </PopIn>
              ) : wrong ? (
                <Ionicons name="close" size={20} color={colors.amber} />
              ) : (
                <View style={styles.radio} />
              )}
            </PressableScale>
            </Animated.View>
          );
        })}
        </FadeIn>

        {solved ? (
          <FadeIn key={`ok-${index}`} style={[styles.feedback, { backgroundColor: colors.softTeal }]}>
            <Ionicons name="star-outline" size={20} color={colors.teal} />
            <View style={styles.flex}>
              <Text style={[styles.feedbackTitle, { color: colors.teal }]}>{t("correctStars", { count: QUIZ_STARS })}</Text>
              <Text style={styles.feedbackBody}>{question.explain}</Text>
            </View>
          </FadeIn>
        ) : picked != null ? (
          <FadeIn key={`miss-${index}-${picked}`} style={[styles.feedback, { backgroundColor: colors.softAmber }]}>
            <Ionicons name="refresh" size={20} color={colors.amber} />
            <Text style={[styles.feedbackTitle, styles.flex, { color: colors.amber }]}>{t("almost")}</Text>
          </FadeIn>
        ) : null}

        {!solved ? (
          <Pressable onPress={() => setHintOpen(true)} accessibilityRole="button" style={styles.hintLink} hitSlop={8}>
            <Ionicons name="eye-outline" size={18} color={colors.blue} />
            <Text style={styles.hintLinkText}>{t("hint")}</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <FloatUp trigger={earned} style={styles.floatStars}>
          <View style={[styles.floatPill, { backgroundColor: colors.softTeal }]}>
            <Ionicons name="star" size={14} color={colors.teal} />
            <Text style={[styles.floatText, { color: colors.teal }]}>+{QUIZ_STARS}</Text>
          </View>
        </FloatUp>
        <PrimaryButton title={t("next")} onPress={next} disabled={!solved} />
      </View>

      <BottomSheet visible={hintOpen} onClose={() => setHintOpen(false)} title={t("hint")} subtitle={t("hintSub")}>
        <View style={styles.sheetBody}>
          <View style={styles.row}>
            <IconTile icon="eye-outline" tone="violet" size={40} />
            <Text style={[styles.hintText, styles.flex]}>{question.hint}</Text>
          </View>
          {question.example ? (
            <View style={styles.example}>
              <Text style={styles.exampleText}>{question.example}</Text>
            </View>
          ) : null}
          <PrimaryButton title={t("hintOk")} onPress={() => setHintOpen(false)} />
        </View>
      </BottomSheet>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
  pressed: { opacity: 0.8 },
  top: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingTop: space[3] },
  segments: { flex: 1, flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: c.track },
  counter: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textSecondary },
  content: { ...COLUMN, padding: space[5], gap: space[3] },
  kicker: { ...type.caption, letterSpacing: 0.6, fontFamily: "Inter_700Bold", color: c.blue },
  title: { ...type.h1, color: c.textPrimary, marginBottom: space[2] },
  questionCard: {
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: c.border,
    padding: space[5],
    gap: space[2],
  },
  question: { ...type.h2, color: c.textPrimary },
  translation: { ...type.bodySmall, color: c.textSecondary },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 56,
    paddingHorizontal: space[5],
    borderRadius: radius.l,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  optionRight: { borderColor: c.teal, backgroundColor: c.softTeal },
  optionWrong: { borderColor: c.amber, backgroundColor: c.softAmber },
  optionText: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: c.border },
  feedback: { flexDirection: "row", alignItems: "flex-start", gap: space[3], padding: space[4], borderRadius: radius.l },
  feedbackTitle: { ...type.body, fontFamily: "Inter_700Bold" },
  feedbackBody: { ...type.bodySmall, color: c.textPrimary, marginTop: 2 },
  hintLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: space[2] },
  hintLinkText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.blue },
  footer: { paddingHorizontal: space[5], paddingBottom: space[3] },
  questionBlock: { gap: space[3] },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2], minHeight: 28 },
  floatStars: { position: "absolute", top: -40, alignSelf: "center" },
  floatPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  floatText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  sheetBody: { paddingHorizontal: space[5], paddingBottom: space[4], gap: space[4] },
  hintText: { ...type.body, color: c.textPrimary },
  example: { backgroundColor: c.softViolet, borderRadius: radius.m, padding: space[4] },
  exampleText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.violet },
});
