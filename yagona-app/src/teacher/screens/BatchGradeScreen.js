// 5.6 «Проверка пачкой» (Figma): every handed-in work of one homework on one
// screen — a score chip per student, one comment for all, one send button.
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, Card, EmptyState } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { FadeIn, PressableScale } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { useTeacher } from "../TeacherProvider";
import { submittedLabel } from "./TeacherReviewScreen";
import { COLUMN } from "../../layout";

export const COMMENT_KEYS = ["t_cmtGreat", "t_cmtGood", "t_cmtMistakes", "t_cmtNeat"];

// Quick scores: full, about 80% and about 60% of the maximum.
export function quickScores(max) {
  if (!max) return [];
  return [...new Set([max, Math.round(max * 0.8), Math.round(max * 0.6)])];
}

export default function BatchGradeScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view, refresh } = useTeacher();
  const homeworkId = route.params?.homework;
  // Keep the list fixed while grading, even after the queue refreshes.
  const [items] = useState(() => (view?.queue || []).filter((s) => !homeworkId || s.homework === homeworkId));
  const [scores, setScores] = useState({});
  const [comment, setComment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState({});
  const homework = homeworkId ? view?.homeworksById[homeworkId] : null;

  const ready = useMemo(() => items.filter((s) => scores[s.id] !== undefined && !done[s.id]), [items, scores, done]);

  const fillAll = () => {
    const next = {};
    items.forEach((s) => {
      if (!done[s.id]) next[s.id] = s.max_score || null;
    });
    setScores(next);
  };

  const send = async () => {
    if (!ready.length) {
      toast(t("t_pickScores"), "info");
      return;
    }
    setBusy(true);
    let ok = 0;
    for (const s of ready) {
      try {
        await api.post(`/homework-submissions/${s.id}/grade`, { score: scores[s.id], feedback: comment ? t(comment) : "" });
        ok += 1;
        setDone((prev) => ({ ...prev, [s.id]: true }));
      } catch {
        // keep going: the row stays on screen so it can be sent again
      }
    }
    setBusy(false);
    refresh();
    if (ok === ready.length) {
      toast(t("t_gradesSent", { count: ok }), "success");
      navigation.goBack();
    } else {
      toast(t("t_someFailed", { n: ready.length - ok }), "error");
    }
  };

  const left = items.filter((s) => !done[s.id]);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StackHeader
        title={t("t_batchGrade")}
        sub={[homework?.title || items[0]?.homework_title, homework?.group_name || items[0]?.groupName].filter(Boolean).join(" · ")}
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {!left.length ? <EmptyState icon="checkmark-done-outline" title={t("t_queueEmpty")} body={t("t_queueEmptyBody")} /> : null}
        {left.length ? (
          <>
            <Caption title={t("t_worksCount", { count: left.length })} action={t("t_allMax")} onAction={fillAll} />
            <Card style={styles.list}>
              {left.map((s, i) => {
                const options = quickScores(s.max_score);
                return (
                  <FadeIn key={s.id} delay={Math.min(i, 8) * 45} style={[styles.row, i < left.length - 1 && styles.rowLine]}>
                    <Pressable style={styles.who} onPress={() => navigation.navigate("Grade", { id: s.id })} accessibilityRole="button">
                      <Avatar name={s.student_name} size={36} />
                      <View style={styles.flex}>
                        <Text style={styles.name} numberOfLines={1}>
                          {s.student_name}
                        </Text>
                        <Text style={styles.sub} numberOfLines={1}>
                          {[s.status === "late" ? t("t_late") : null, submittedLabel(s.submitted_at, language, t), s.text].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                      <Ionicons name="open-outline" size={16} color={colors.textSecondary} />
                    </Pressable>
                    <View style={styles.chips}>
                      {(options.length ? options : [null]).map((v) => {
                        const on = scores[s.id] === v;
                        return (
                          <PressableScale
                            key={String(v)}
                            scaleTo={0.9}
                            onPress={() => setScores((prev) => ({ ...prev, [s.id]: on ? undefined : v }))}
                            style={[styles.chip, on && styles.chipOn]}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on }}
                          >
                            <Text style={[styles.chipText, on && styles.chipTextOn]}>{v == null ? t("t_accept") : `${v}/${s.max_score}`}</Text>
                          </PressableScale>
                        );
                      })}
                    </View>
                  </FadeIn>
                );
              })}
            </Card>

            <Caption title={t("t_commentForAll")} />
            <View style={styles.wrap}>
              {COMMENT_KEYS.map((key) => (
                <PressableScale
                  key={key}
                  scaleTo={0.94}
                  onPress={() => setComment(comment === key ? null : key)}
                  style={[styles.chip, comment === key && styles.chipOn]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: comment === key }}
                >
                  <Text style={[styles.chipText, comment === key && styles.chipTextOn]}>{t(key)}</Text>
                </PressableScale>
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
      {left.length ? (
        <View style={styles.footer}>
          <PrimaryButton
            tone="teal"
            icon="send"
            title={ready.length ? t("t_sendGrades", { count: ready.length }) : t("t_pickScores")}
            busy={busy}
            disabled={!ready.length}
            onPress={send}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[8], gap: space[3] },
  list: { padding: 0, overflow: "hidden" },
  row: { gap: space[2], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  who: { flexDirection: "row", alignItems: "center", gap: space[3] },
  name: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  chips: { flexDirection: "row", gap: space[2], paddingLeft: 48 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    paddingHorizontal: space[3],
    paddingVertical: 7,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  chipOn: { backgroundColor: c.teal, borderColor: c.teal },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: "#FFFFFF" },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3] },
});
