// 5.4 «Оценка работы» (Figma): the student's answer, a big score,
// quick choices, a comment and one «Отправить ученику».
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Card, Field, IconButton, Notice, Pill } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { openWebLink } from "../../openLink";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { useTeacher } from "../TeacherProvider";
import { submittedLabel } from "./TeacherReviewScreen";
import { COLUMN } from "../../layout";

export default function GradeScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { refresh } = useTeacher();
  const id = route.params?.id;
  const [work, setWork] = useState(null);
  const [error, setError] = useState(null);
  const [score, setScore] = useState("");
  const [feedback, setFeedback] = useState("");
  const [mode, setMode] = useState("grade");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get(`/homework-submissions/${id}`)
      .then((data) => {
        if (cancelled) return;
        setWork(data);
        if (data.score != null) setScore(String(data.score));
        if (data.feedback) setFeedback(data.feedback);
      })
      .catch((e) => !cancelled && setError(e?.message || t("homeLoadError")));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const max = work?.max_score || null;
  const quick = max
    ? [
        { key: "excellent", label: t("t_excellent"), value: max },
        { key: "good", label: t("t_good"), value: Math.round(max * 0.8) },
      ]
    : [];

  const send = async () => {
    const value = score.trim() === "" ? null : Number(score);
    if (mode === "grade") {
      if (value != null && (!Number.isInteger(value) || value < 0 || (max && value > max))) {
        toast(max ? t("t_scoreRange", { max }) : t("t_scoreInvalid"), "error");
        return;
      }
    } else if (!feedback.trim()) {
      toast(t("t_reworkNeedsComment"), "info");
      return;
    }
    setBusy(true);
    try {
      if (mode === "grade") {
        await api.post(`/homework-submissions/${id}/grade`, { score: value, feedback: feedback.trim() });
        toast(t("t_gradeSent"), "success");
      } else {
        await api.post(`/homework-submissions/${id}/return`, { feedback: feedback.trim() });
        toast(t("t_returned"), "success");
      }
      refresh();
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} label={t("back")} />
        <View style={styles.flex}>
          <Text style={styles.title}>{t("t_gradeWork")}</Text>
          {work ? (
            <Text style={styles.sub} numberOfLines={1}>
              {`${work.student_name} · ${work.homework_title}`}
            </Text>
          ) : null}
        </View>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {!work && !error ? <ActivityIndicator color={colors.blue} style={{ marginTop: space[8] }} /> : null}
        {error ? (
          <View style={styles.pad}>
            <Notice>{error}</Notice>
          </View>
        ) : null}
        {work ? (
          <>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Card style={styles.gap}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{t("t_answer")}</Text>
                  <Text style={[styles.sub, work.status === "late" && { color: colors.red }]}>
                    {work.status === "late" ? `${t("t_late")} · ` : ""}
                    {submittedLabel(work.submitted_at, language, t)}
                    {work.attempt > 1 ? ` · ${t("t_attempt", { n: work.attempt })}` : ""}
                  </Text>
                </View>
                {work.text ? <Text style={styles.answer}>{work.text}</Text> : null}
                {work.link ? (
                  <Pressable onPress={() => openWebLink(work.link)} style={styles.file} accessibilityRole="link">
                    <Ionicons name="link-outline" size={18} color={colors.blue} />
                    <Text style={[styles.fileText, styles.flex]} numberOfLines={1}>
                      {work.link}
                    </Text>
                  </Pressable>
                ) : null}
                {(work.files || []).map((f) => (
                  <Pressable key={f.id} onPress={() => openWebLink(f.download_url)} style={styles.file} accessibilityRole="link">
                    <Ionicons name="document-attach-outline" size={18} color={colors.blue} />
                    <Text style={[styles.fileText, styles.flex]} numberOfLines={1}>
                      {f.original_name}
                    </Text>
                    <Ionicons name="open-outline" size={16} color={colors.textSecondary} />
                  </Pressable>
                ))}
                {!work.text && !work.link && !work.files?.length ? <Text style={styles.sub}>{t("t_emptyAnswer")}</Text> : null}
              </Card>

              <Card style={styles.gap}>
                <Text style={styles.sub}>{t("t_finalScore")}</Text>
                <View style={styles.scoreRow}>
                  <TextInput
                    value={mode === "grade" ? score : ""}
                    editable={mode === "grade"}
                    onChangeText={(v) => setScore(v.replace(/\D/g, "").slice(0, 4))}
                    keyboardType="number-pad"
                    placeholder="—"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.score, { width: Math.max(64, 36 * Math.max(1, (mode === "grade" ? score : "").length)) }]}
                    accessibilityLabel={t("t_finalScore")}
                  />
                  {max ? <Text style={styles.max}>/ {max}</Text> : null}
                </View>
                <View style={styles.chips}>
                  {quick.map((q) => {
                    const on = mode === "grade" && score === String(q.value);
                    return (
                      <Pressable
                        key={q.key}
                        onPress={() => {
                          setMode("grade");
                          setScore(String(q.value));
                        }}
                        style={[styles.chip, on && styles.chipOn]}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{q.label}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable onPress={() => setMode(mode === "return" ? "grade" : "return")} style={[styles.chip, mode === "return" && styles.chipWarn]}>
                    <Text style={[styles.chipText, mode === "return" && { color: colors.amber }]}>{t("t_rework")}</Text>
                  </Pressable>
                </View>
                {mode === "return" ? <Pill label={t("t_reworkHint")} tone="amber" /> : null}
              </Card>

              <Field
                label={t("t_comment")}
                value={feedback}
                onChangeText={setFeedback}
                placeholder={mode === "return" ? t("t_reworkPlaceholder") : t("t_commentPlaceholder")}
                multiline
                leftIcon="chatbox-outline"
              />
            </ScrollView>
            <View style={styles.footer}>
              <PrimaryButton
                tone="teal"
                title={mode === "return" ? t("t_sendRework") : t("t_sendToStudent")}
                busy={busy}
                onPress={send}
              />
            </View>
          </>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  pad: { padding: space[5] },
  header: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  title: { ...type.h2, color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[6], gap: space[3] },
  gap: { gap: space[2] },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  cardTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  answer: { ...type.body, color: c.textPrimary },
  file: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    padding: space[3],
    borderRadius: radius.m,
    backgroundColor: c.softBlue,
  },
  fileText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  scoreRow: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  score: { fontSize: 56, lineHeight: 64, fontFamily: "Inter_700Bold", color: c.textPrimary, padding: 0, flexGrow: 0, flexShrink: 0 },
  max: { ...type.h2, color: c.textSecondary, marginBottom: 10 },
  chips: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
  chip: { paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.m, backgroundColor: c.softGray },
  chipOn: { backgroundColor: c.softTeal },
  chipWarn: { backgroundColor: c.softAmber },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: c.teal },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3] },
});
