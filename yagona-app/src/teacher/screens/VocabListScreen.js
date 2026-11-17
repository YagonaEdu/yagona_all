// One word list: its words, add or paste many, publish for students, rename,
// delete, or start an exam from it. The server allows editing only the
// teacher's own lists and lists of their groups; others are read-only.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../../api";
import { Card, EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { FadeIn, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, ErrorBox, StackHeader } from "../components";
import { confirmAction } from "../confirm";
import { COLUMN } from "../../layout";

export default function VocabListScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const id = route.params?.id;
  const [list, setList] = useState(null);
  const [words, setWords] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    try {
      const [l, w] = await Promise.all([api.get(`/vocab-lists/${id}`), api.get(`/vocab-lists/${id}/words`)]);
      setList(l);
      setWords(Array.isArray(w) ? w : []);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const togglePublish = async () => {
    setBusy(true);
    try {
      setList(await api.patch(`/vocab-lists/${id}`, { is_published: !list.is_published }));
      toast(list.is_published ? t("t_vocabHidden") : t("t_vocabPublished"), "success");
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({ title: t("t_vocabDelete"), message: t("t_vocabDeleteBody"), ok: t("t_delete"), cancel: t("cancel") });
    if (!ok) return;
    try {
      await api.delete(`/vocab-lists/${id}`);
      toast(t("t_deleted"), "success");
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };

  const q = search.trim().toLowerCase();
  const shown = (words || []).filter((w) => !q || w.term.toLowerCase().includes(q) || w.translation.toLowerCase().includes(q));

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={list?.title || t("t_vocabLists")}
        sub={list ? [list.group_name || list.course_name, list.level, t("t_exWords", { count: words?.length || 0 })].filter(Boolean).join(" · ") : " "}
        onBack={() => navigation.goBack()}
        right={list ? <IconButton icon="create-outline" label={t("t_vocabEdit")} onPress={() => navigation.navigate("VocabListEdit", { list })} /> : null}
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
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
        {failed && !list ? <ErrorBox onRetry={load} /> : null}
        {!list && !failed ? <Skeleton height={160} /> : null}
        {list ? (
          <Stagger gap={space[3]}>
            <FadeIn style={styles.status}>
              <Pill label={list.is_published ? t("t_vocabVisible") : t("t_exDraft")} tone={list.is_published ? "teal" : "amber"} dot={list.is_published} />
              <Text style={[styles.sub, styles.flex]}>{list.is_published ? t("t_vocabVisibleHint") : t("t_vocabDraftHint")}</Text>
            </FadeIn>

            <View style={styles.actions}>
              <View style={styles.flex}>
                <PrimaryButton tone="teal" variant="outline" icon="add" title={t("t_vocabAddShort")} onPress={() => navigation.navigate("VocabWordEdit", { list: id })} />
              </View>
              <View style={styles.flex}>
                <PrimaryButton tone="teal" variant="outline" icon="clipboard-outline" title={t("t_vocabPasteShort")} onPress={() => navigation.navigate("VocabImport", { list: id })} />
              </View>
            </View>

            {words?.length > 6 ? (
              <View style={styles.search}>
                <Ionicons name="search" size={18} color={colors.textSecondary} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder={t("t_vocabSearch")}
                  placeholderTextColor={colors.textMuted}
                  style={styles.searchInput}
                  accessibilityLabel={t("t_vocabSearch")}
                />
              </View>
            ) : null}

            <Caption title={t("t_vocabWordsTitle")} />
            {words && !words.length ? <EmptyState icon="text-outline" title={t("t_vocabNoWords")} body={t("t_vocabNoWordsBody")} /> : null}
            {shown.length ? (
              <Card style={styles.list}>
                {shown.map((w, i) => (
                  <Pressable
                    key={w.id}
                    onPress={() => navigation.navigate("VocabWordEdit", { list: id, word: w })}
                    style={[styles.row, i < shown.length - 1 && styles.rowLine]}
                    accessibilityRole="button"
                    accessibilityLabel={`${w.term} — ${w.translation}`}
                  >
                    <Text style={styles.num}>{i + 1}</Text>
                    <View style={styles.flex}>
                      <Text style={styles.term} numberOfLines={1}>
                        {w.term}
                        {w.transcription ? <Text style={styles.sub}>{`  ${w.transcription}`}</Text> : null}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {w.translation}
                      </Text>
                    </View>
                    <Ionicons name="create-outline" size={18} color={colors.textSecondary} />
                  </Pressable>
                ))}
              </Card>
            ) : null}

            <PrimaryButton
              tone="teal"
              icon={list.is_published ? "eye-off-outline" : "send"}
              variant={list.is_published ? "outline" : "solid"}
              title={list.is_published ? t("t_vocabHide") : t("t_vocabPublish")}
              busy={busy}
              onPress={togglePublish}
            />
            {list.is_published && words?.length ? (
              <PrimaryButton tone="teal" icon="school-outline" title={t("t_vocabMakeExam")} onPress={() => navigation.navigate("NewExam", { group: list.group, list: id })} />
            ) : null}
            <Pressable onPress={remove} style={styles.danger} accessibilityRole="button">
              <Ionicons name="trash-outline" size={18} color={colors.red} />
              <Text style={styles.dangerText}>{t("t_vocabDelete")}</Text>
            </Pressable>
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
  status: { flexDirection: "row", alignItems: "center", gap: space[2] },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  actions: { flexDirection: "row", gap: space[2] },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  searchInput: { flex: 1, ...type.body, color: c.textPrimary, paddingVertical: space[3] },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  num: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.textSecondary, minWidth: 20 },
  term: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  danger: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2], paddingVertical: space[3] },
  dangerText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.red },
});
