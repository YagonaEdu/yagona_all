// Vocabulary practice tasks besides the flashcard (VocabScreen):
//  - ChoiceTask: the word (or its translation) and 4 options; tap one, then «Keyingisi».
//  - SentenceTask: the student writes a sentence with the word; Yagona AI checks it.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

const show = (value) =>
  String(value || "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");

export function ChoiceTask({ card, exercise, onAnswer, onNext }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const [picked, setPicked] = useState(null);
  const reverse = exercise.mode === "reverse";
  const correct = picked !== null && exercise.options[picked] === exercise.answer;

  useEffect(() => setPicked(null), [card.id]);

  function pick(index) {
    if (picked !== null) return;
    setPicked(index);
    onAnswer(exercise.options[index] === exercise.answer);
  }

  return (
    <View style={styles.box}>
      <Text style={styles.kind}>{reverse ? t("vt_pickWord") : t("vt_pickTranslation")}</Text>
      <View style={styles.prompt}>
        <Text style={styles.promptText} adjustsFontSizeToFit numberOfLines={2}>
          {reverse ? show(exercise.prompt) : exercise.prompt}
        </Text>
        {!reverse && card.transcription ? <Text style={styles.sub}>[{card.transcription}]</Text> : null}
      </View>
      <View style={styles.options}>
        {exercise.options.map((option, index) => {
          const right = picked !== null && option === exercise.answer;
          const wrong = picked === index && !right;
          return (
            <Pressable
              key={option}
              onPress={() => pick(index)}
              disabled={picked !== null}
              accessibilityRole="button"
              accessibilityState={{ selected: picked === index }}
              style={({ pressed }) => [
                styles.option,
                right && styles.optionRight,
                wrong && styles.optionWrong,
                picked !== null && !right && !wrong && styles.optionDim,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.optionNum}>
                <Text style={styles.optionNumText}>{index + 1}</Text>
              </View>
              <Text style={styles.optionText}>{reverse ? option : show(option)}</Text>
              {right ? <Ionicons name="checkmark-circle" size={22} color={colors.teal} /> : null}
              {wrong ? <Ionicons name="close-circle" size={22} color={colors.red} /> : null}
            </Pressable>
          );
        })}
      </View>
      {picked !== null ? (
        <View style={[styles.result, correct ? styles.resultRight : styles.resultWrong]}>
          <Text style={[styles.resultText, { color: correct ? colors.teal : colors.red }]}>
            {correct ? t("vt_correct") : `${t("vt_answerIs")}: ${reverse ? exercise.answer : show(exercise.answer)}`}
          </Text>
          <Pressable onPress={onNext} accessibilityRole="button" style={({ pressed }) => [styles.next, pressed && styles.pressed]}>
            <Text style={styles.nextText}>{t("vt_next")}</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

export function SentenceTask({ card, check, onDone }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setText("");
    setResult(null);
    setError(false);
  }, [card.id]);

  async function submit() {
    const sentence = text.trim();
    if (!sentence || busy) return;
    setBusy(true);
    setError(false);
    try {
      setResult(await check(card.id, sentence, language));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.box}>
      <Text style={styles.kind}>{t("vt_makeSentence")}</Text>
      <View style={styles.prompt}>
        <Text style={styles.promptText} adjustsFontSizeToFit numberOfLines={2}>
          {card.term}
        </Text>
        <Text style={styles.sub}>{show(card.translation)}</Text>
      </View>
      {!result ? (
        <>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t("vt_sentencePlaceholder", { word: card.term })}
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={300}
            style={styles.input}
            autoCapitalize="sentences"
            accessibilityLabel={t("vt_makeSentence")}
          />
          {error ? <Text style={styles.error}>{t("tutorError")}</Text> : null}
          <Pressable
            onPress={submit}
            disabled={!text.trim() || busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.next, styles.checkBtn, (!text.trim() || busy) && styles.off, pressed && styles.pressed]}
          >
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="sparkles" size={18} color="#fff" />}
            <Text style={styles.nextText}>{busy ? t("vt_checking") : t("vt_check")}</Text>
          </Pressable>
        </>
      ) : (
        <View style={[styles.review, result.correct ? styles.resultRight : styles.resultWrong]}>
          <Text style={[styles.reviewTitle, { color: result.correct ? colors.teal : colors.red }]}>
            {result.correct ? t("vt_sentenceGood") : t("vt_sentenceAlmost")}
          </Text>
          {result.feedback ? <Text style={styles.reviewText}>{result.feedback}</Text> : null}
          {result.corrected && result.corrected !== text.trim() ? (
            <Text style={styles.reviewText}>
              <Text style={styles.bold}>{t("vt_corrected")}: </Text>
              {result.corrected}
            </Text>
          ) : null}
          {result.example ? (
            <Text style={styles.reviewText}>
              <Text style={styles.bold}>{t("vt_example")}: </Text>
              {result.example}
            </Text>
          ) : null}
          <Pressable
            onPress={() => onDone(result.correct)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.next, pressed && styles.pressed]}
          >
            <Text style={styles.nextText}>{t("vt_next")}</Text>
            <Ionicons name="arrow-forward" size={18} color="#fff" />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const makeStyles = (c) => ({
  pressed: { opacity: 0.85 },
  off: { opacity: 0.45 },
  box: {
    gap: space[4],
    padding: space[5],
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  kind: {
    alignSelf: "flex-start",
    paddingHorizontal: space[3],
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: c.softBlue,
    color: c.blue,
    ...type.caption,
    fontFamily: "Inter_700Bold",
  },
  prompt: { alignItems: "center", gap: 4, paddingVertical: space[3] },
  promptText: { fontSize: 30, lineHeight: 38, fontFamily: "Inter_700Bold", color: c.textPrimary, textAlign: "center" },
  sub: { ...type.body, color: c.textSecondary, textAlign: "center" },
  options: { gap: space[3] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.l,
    borderWidth: 2,
    borderColor: c.border,
    backgroundColor: c.background,
  },
  optionRight: { borderColor: c.teal, backgroundColor: c.softTeal },
  optionWrong: { borderColor: c.red, backgroundColor: c.softRed },
  optionDim: { opacity: 0.5 },
  optionNum: { width: 26, height: 26, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: c.surface },
  optionNumText: { ...type.caption, fontFamily: "Inter_700Bold", color: c.textSecondary },
  optionText: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  result: { gap: space[3], padding: space[4], borderRadius: radius.l },
  resultRight: { backgroundColor: c.softTeal },
  resultWrong: { backgroundColor: c.softRed },
  resultText: { ...type.body, fontFamily: "Inter_700Bold" },
  next: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    minHeight: 50,
    borderRadius: radius.l,
    backgroundColor: c.blue,
  },
  checkBtn: { backgroundColor: c.violet },
  nextText: { ...type.button, color: "#fff" },
  input: {
    minHeight: 96,
    padding: space[4],
    borderRadius: radius.l,
    borderWidth: 2,
    borderColor: c.border,
    backgroundColor: c.background,
    color: c.textPrimary,
    textAlignVertical: "top",
    ...type.body,
  },
  error: { ...type.bodySmall, color: c.red },
  review: { gap: space[2], padding: space[4], borderRadius: radius.l },
  reviewTitle: { ...type.body, fontFamily: "Inter_700Bold" },
  reviewText: { ...type.body, color: c.textPrimary },
  bold: { fontFamily: "Inter_700Bold" },
});
