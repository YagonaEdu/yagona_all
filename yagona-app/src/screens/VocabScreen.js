// Flashcards for the words due today. Tap the card to see the translation,
// then answer «Знаю» / «Не помню»; the server moves the word between boxes.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { BrandPattern } from "../components/BrandPattern";
import { ChoiceTask, SentenceTask } from "../components/VocabTasks";
import { EmptyState, PrimaryButton, ProgressBar, Screen, Skeleton } from "../components/ui";
import { useVocab } from "../data/useVocab";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

export default function VocabScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const listId = route.params?.listId;
  const vocab = useVocab(listId);
  const [queue, setQueue] = useState(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);

  // Take a snapshot of the queue once it arrives, so answering does not
  // reshuffle the cards under the student's finger.
  useEffect(() => {
    if (!vocab.loading && queue === null) setQueue(vocab.cards);
  }, [vocab.loading, vocab.cards, queue]);

  const title = route.params?.title || t("dz_vocab");
  const cards = queue || [];
  const card = cards[index];
  const finished = queue !== null && index >= cards.length && cards.length > 0;
  // The task for this card: multiple choice, reverse choice, a sentence or the flashcard.
  const mode = card?.exercise?.mode || "flashcard";

  function next(isKnown) {
    if (isKnown) setKnown((value) => value + 1);
    setFlipped(false);
    setIndex((value) => value + 1);
  }

  function answer(isKnown) {
    if (!card) return;
    vocab.review(card.id, isKnown);
    if (isKnown) setKnown((value) => value + 1);
    setFlipped(false);
    setIndex((value) => value + 1);
  }

  return (
    <Screen title={title} onBack={navigation.goBack}>
      {queue === null ? <Skeleton height={320} /> : null}

      {queue !== null && !cards.length ? (
        <EmptyState icon="checkmark-done-outline" title={t("dz_wordsNoneDue")} body={t("dz_wordsNoneDueBody")} />
      ) : null}

      {card ? (
        <>
          <View style={styles.progressRow}>
            <Text style={styles.counter}>{t("dz_cardOf", { n: index + 1, total: cards.length })}</Text>
            {card.list_title ? (
              <Text style={styles.listName} numberOfLines={1}>
                {card.list_title}
              </Text>
            ) : null}
          </View>
          <ProgressBar value={index / cards.length} color={colors.teal} height={6} />

          {mode === "choice" || mode === "reverse" ? (
            <ChoiceTask
              card={card}
              exercise={card.exercise}
              onAnswer={(isKnown) => {
                vocab.review(card.id, isKnown);
                card.answeredKnown = isKnown;
              }}
              onNext={() => next(card.answeredKnown)}
            />
          ) : null}
          {mode === "sentence" ? (
            <SentenceTask card={card} check={vocab.checkSentence} onDone={next} />
          ) : null}
          {mode === "flashcard" ? (
          <>
          <Pressable
            onPress={() => setFlipped((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={flipped ? `${card.term}: ${card.translation}` : `${card.term}. ${t("dz_tapToFlip")}`}
            style={({ pressed }) => [styles.card, flipped && styles.cardFlipped, pressed && styles.pressed]}
          >
            <BrandPattern size={200} opacity={flipped ? 0.2 : 0.12} style={styles.pattern} />
            {card.part_of_speech ? <Text style={[styles.pos, flipped && styles.onDark]}>{card.part_of_speech}</Text> : null}
            <Text style={[styles.term, flipped && styles.onDark]} adjustsFontSizeToFit numberOfLines={2}>
              {card.term}
            </Text>
            {card.transcription ? (
              <Text style={[styles.transcription, flipped && styles.onDarkSoft]}>[{card.transcription}]</Text>
            ) : null}
            {flipped ? (
              <View style={styles.back}>
                <View style={styles.rule} />
                <Text style={styles.translation}>{card.translation}</Text>
                {card.example ? <Text style={styles.example}>{card.example}</Text> : null}
              </View>
            ) : (
              <View style={styles.hint}>
                <Ionicons name="sync-outline" size={16} color={colors.textSecondary} />
                <Text style={styles.hintText}>{t("dz_tapToFlip")}</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.actions}>
            <Pressable
              onPress={() => answer(false)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.action, styles.again, pressed && styles.pressed]}
            >
              <Ionicons name="refresh" size={20} color={colors.red} />
              <Text style={[styles.actionText, { color: colors.red }]}>{t("dz_dontKnow")}</Text>
            </Pressable>
            <Pressable
              onPress={() => answer(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.action, styles.knowBtn, pressed && styles.pressed]}
            >
              <Ionicons name="checkmark" size={20} color={colors.onPrimary} />
              <Text style={[styles.actionText, { color: colors.onPrimary }]}>{t("dz_know")}</Text>
            </Pressable>
          </View>
          </>
          ) : null}
        </>
      ) : null}

      {finished ? (
        <View style={styles.done}>
          <EmptyState
            icon="trophy-outline"
            title={t("dz_reviewDone", { count: cards.length })}
            body={t("dz_reviewDoneBody", { known, again: cards.length - known })}
          />
          <PrimaryButton title={t("dz_backToPractice")} onPress={navigation.goBack} />
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  pressed: { opacity: 0.85 },
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3] },
  counter: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary, fontVariant: ["tabular-nums"] },
  listName: { ...type.caption, flexShrink: 1, color: c.textSecondary },
  card: {
    minHeight: 300,
    borderRadius: radius.xxl,
    padding: space[6],
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    overflow: "hidden",
  },
  cardFlipped: { backgroundColor: c.brandSurface, borderColor: c.brandSurface },
  pattern: { position: "absolute", right: -70, top: -70 },
  pos: { ...type.caption, color: c.teal, letterSpacing: 0.4 },
  term: { fontSize: 32, lineHeight: 40, fontFamily: "Inter_700Bold", color: c.textPrimary, textAlign: "center" },
  transcription: { ...type.body, color: c.textSecondary },
  onDark: { color: c.onPrimary },
  onDarkSoft: { color: "rgba(255,255,255,0.7)" },
  back: { alignItems: "center", gap: space[2], marginTop: space[2] },
  rule: { width: 40, height: 2, borderRadius: 1, backgroundColor: "rgba(43,196,176,0.7)", marginBottom: space[2] },
  translation: { ...type.h2, color: c.onPrimary, textAlign: "center" },
  example: { ...type.bodySmall, color: "rgba(255,255,255,0.8)", textAlign: "center", fontStyle: "italic" },
  hint: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: space[4] },
  hintText: { ...type.bodySmall, color: c.textSecondary },
  actions: { flexDirection: "row", gap: space[3] },
  action: {
    flex: 1,
    minHeight: 56,
    borderRadius: radius.l,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
  },
  again: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  knowBtn: { backgroundColor: c.teal },
  actionText: { ...type.button },
  done: { gap: space[3] },
});
