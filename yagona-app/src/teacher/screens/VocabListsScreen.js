// The teacher's word lists (/vocab-lists): the center's lists for their groups
// and their own. A tap opens the words; «+» makes a new list.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { PressableScale, Stagger } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { ErrorBox, StackHeader } from "../components";
import { getAll } from "../data";
import { COLUMN } from "../../layout";

export default function VocabListsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const [lists, setLists] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setLists(await getAll("/vocab-lists"));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <StackHeader
        title={t("t_vocabLists")}
        sub={lists ? t("t_vocabListsCount", { count: lists.length }) : " "}
        onBack={() => navigation.goBack()}
        right={<IconButton icon="add" label={t("t_newVocabList")} onPress={() => navigation.navigate("VocabListEdit")} />}
      />
      <ScrollView
        contentContainerStyle={styles.content}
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
        {failed && !lists ? <ErrorBox onRetry={load} /> : null}
        {!lists && !failed ? <Skeleton height={140} /> : null}
        {lists && !lists.length ? (
          <View style={styles.gap}>
            <EmptyState icon="book-outline" title={t("t_vocabNone")} body={t("t_vocabNoneBody")} />
            <PrimaryButton tone="teal" icon="add" title={t("t_newVocabList")} onPress={() => navigation.navigate("VocabListEdit")} />
          </View>
        ) : null}
        <Stagger gap={space[2]}>
          {(lists || []).map((l) => (
            <PressableScale
              key={l.id}
              scaleTo={0.98}
              onPress={() => navigation.navigate("VocabList", { id: l.id })}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={l.title}
            >
              <View style={[styles.icon, { backgroundColor: l.is_published ? colors.softTeal : colors.softGray }]}>
                <Ionicons name="book-outline" size={20} color={l.is_published ? colors.teal : colors.textSecondary} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={1}>
                  {l.title}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {[l.group_name || l.course_name, l.level, t("t_exWords", { count: l.word_count || 0 })].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {!l.is_published ? <Pill label={t("t_exDraft")} tone="amber" dot={false} /> : <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />}
            </PressableScale>
          ))}
        </Stagger>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[12], gap: space[3] },
  gap: { gap: space[3] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  icon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  title: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
