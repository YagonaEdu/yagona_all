// «Проверь себя»: the student builds a practice test from a word list or a
// lesson material (the AI writes the questions) and sees their past tests.
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { api, getOptional } from "../api";
import { EmptyState, Notice, PrimaryButton, Screen, SectionTitle, Skeleton } from "../components/ui";
import { formatLongDate } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

const KINDS = { vocab: ["words", "sentences", "mix"], material: ["choice", "short", "mix"] };
const COUNTS = [5, 10, 20];
// Writing questions from a long material can take the AI a while.
const CREATE_TIMEOUT = 120000;

function Chips({ options, value, onChange }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.chips} accessibilityRole="radiogroup">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            style={[styles.chip, active && styles.chipOn]}
          >
            <Text style={[styles.chipText, active && styles.chipTextOn]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SelfTestsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [sources, setSources] = useState({ vocab_lists: [], materials: [] });
  const [history, setHistory] = useState([]);
  const [source, setSource] = useState("vocab");
  const [sourceId, setSourceId] = useState(null);
  const [kind, setKind] = useState("words");
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [src, past] = await Promise.all([
      getOptional("/self-tests/sources"),
      getOptional("/self-tests?page_size=30"),
    ]);
    setSources({ vocab_lists: src.data?.vocab_lists || [], materials: src.data?.materials || [] });
    setHistory(past.data?.results || []);
    setError(src.error ? t("st_loadError") : "");
    setLoading(false);
  }, [t]);

  // Fresh history every time the screen comes back (after finishing a test).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const list = source === "vocab" ? sources.vocab_lists : sources.materials;

  // Keep a valid choice selected when the tab or the lists change.
  useEffect(() => {
    setSourceId((current) => (list.some((item) => item.id === current) ? current : list[0]?.id || null));
  }, [list]);

  const pickSource = (next) => {
    setSource(next);
    setKind(KINDS[next][0]);
  };

  const create = async () => {
    if (!sourceId || busy) return;
    setBusy(true);
    setError("");
    try {
      const test = await api.post(
        "/self-tests",
        { source, source_id: sourceId, kind, count, language },
        { timeout: CREATE_TIMEOUT },
      );
      navigation.navigate("SelfTestRun", { id: test.id, initial: test });
    } catch (err) {
      setError(err?.message === "NETWORK_TIMEOUT" ? t("st_loadError") : err?.message || t("st_loadError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t("st_title")}
      onBack={navigation.goBack}
      refreshing={false}
      onRefresh={load}
      footer={
        <PrimaryButton
          title={busy ? t("st_creating") : t("st_create")}
          icon="sparkles-outline"
          busy={busy}
          disabled={!sourceId}
          onPress={create}
        />
      }
    >
      <Notice>{error}</Notice>
      <SectionTitle title={t("st_new")} />
      <Chips
        options={[
          { value: "vocab", label: t("st_sourceVocab") },
          { value: "material", label: t("st_sourceMaterial") },
        ]}
        value={source}
        onChange={pickSource}
      />

      <Text style={styles.label}>{t("st_pickSource")}</Text>
      {loading ? <Skeleton height={120} /> : null}
      {!loading && !list.length ? (
        <Text style={styles.muted}>{source === "vocab" ? t("st_noVocab") : t("st_noMaterials")}</Text>
      ) : null}
      {list.length ? (
        <View style={styles.list}>
          {list.map((item, index) => {
            const active = item.id === sourceId;
            const meta =
              source === "vocab"
                ? t("dz_wordsShort", { count: item.word_count })
                : [item.course_name, item.topic].filter(Boolean).join(" · ");
            return (
              <Pressable
                key={item.id}
                onPress={() => setSourceId(item.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.rowPressed]}
              >
                <Ionicons
                  name={active ? "radio-button-on" : "radio-button-off"}
                  size={22}
                  color={active ? colors.blue : colors.textMuted}
                />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  {meta ? (
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text style={styles.label}>{t("st_kind")}</Text>
      <Chips
        options={KINDS[source].map((value) => ({ value, label: t(`st_kind_${value}`) }))}
        value={kind}
        onChange={setKind}
      />

      <Text style={styles.label}>{t("st_count")}</Text>
      <Chips
        options={COUNTS.map((value) => ({ value, label: String(value) }))}
        value={count}
        onChange={setCount}
      />

      <SectionTitle title={t("st_history")} />
      {loading ? <ActivityIndicator /> : null}
      {!loading && !history.length ? <EmptyState icon="school-outline" title={t("st_noHistory")} /> : null}
      {history.length ? (
        <View style={styles.list}>
          {history.map((item, index) => {
            const done = item.status === "finished";
            const good = (item.score_percent ?? 0) >= 70;
            return (
              <Pressable
                key={item.id}
                onPress={() => navigation.navigate("SelfTestRun", { id: item.id })}
                accessibilityRole="button"
                accessibilityLabel={item.source_title}
                style={({ pressed }) => [styles.row, index > 0 && styles.divider, pressed && styles.rowPressed]}
              >
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {item.source_title}
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {[t(`st_kind_${item.kind}`), formatLongDate(new Date(item.created_at), language)].join(" · ")}
                  </Text>
                </View>
                {done ? (
                  <Text style={[styles.score, { color: good ? colors.teal : colors.amber }]}>
                    {item.score_percent}%
                  </Text>
                ) : (
                  <Text style={styles.rowEnd}>
                    {t("st_progress", { answered: item.answered_count, total: item.total })}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  label: { ...type.caption, color: c.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 },
  muted: { ...type.bodySmall, color: c.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    minHeight: 40,
    paddingHorizontal: space[4],
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  chipTextOn: { color: c.blue },
  list: {
    backgroundColor: c.surface,
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: c.border },
  rowPressed: { backgroundColor: c.softGray },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary, marginTop: 2 },
  rowEnd: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  score: { ...type.h3, fontFamily: "Inter_700Bold", fontVariant: ["tabular-nums"] },
});
