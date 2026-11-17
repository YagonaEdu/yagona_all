// One homework: every student of the group with their status, and
// «Напомнить» for those who have not handed in.
import { useCallback, useState } from "react";
import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../../api";
import { Avatar, Card, IconButton, Notice, Pill, Screen } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { PressableScale } from "../../components/motion";
import { useToast } from "../../components/Toast";
import { formatClock, formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { confirmAction } from "../confirm";
import { useTeacher } from "../TeacherProvider";

const STATUS = {
  submitted: { key: "t_hs_submitted", tone: "blue" },
  late: { key: "t_hs_late", tone: "red" },
  graded: { key: "t_hs_graded", tone: "teal" },
  returned: { key: "t_hs_returned", tone: "amber" },
  missing: { key: "t_hs_missing", tone: "gray" },
};

export default function TeacherHomeworkScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const id = route.params?.id;
  const [homework, setHomework] = useState(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [reminding, setReminding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const { refresh } = useTeacher();

  // A draft made on the website reaches students only after it is published.
  const publish = async () => {
    setPublishing(true);
    try {
      const updated = await api.patch(`/homeworks/${id}`, { is_published: true });
      setHomework((prev) => ({ ...prev, ...updated, is_published: true }));
      toast(t("t_published"), "success");
      refresh();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setPublishing(false);
    }
  };

  const load = useCallback(async () => {
    try {
      const [hw, list] = await Promise.all([api.get(`/homeworks/${id}`), api.get(`/homeworks/${id}/submissions`)]);
      setHomework(hw);
      setRows(list || []);
      setError(null);
    } catch (e) {
      setError(e?.message || t("homeLoadError"));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const missing = (rows || []).filter((r) => r.status === "missing").length;

  const remind = async () => {
    setReminding(true);
    try {
      const res = await api.post(`/homeworks/${id}/remind`);
      toast(t("t_reminded", { count: res?.sent ?? missing }), "success");
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setReminding(false);
    }
  };

  const due = homework?.due_at ? new Date(homework.due_at) : null;

  // The server deletes a homework only while nobody has handed it in;
  // after that it can be hidden from students instead.
  const handed = (rows || []).some((r) => r.id && r.status !== "missing");
  const remove = async () => {
    const ok = await confirmAction({ title: t("t_deleteHomework"), message: homework.title, ok: t("t_delete"), cancel: t("cancel") });
    if (!ok) return;
    try {
      await api.delete(`/homeworks/${id}`);
      toast(t("t_deleted"), "success");
      refresh();
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };
  const unpublish = async () => {
    const ok = await confirmAction({ title: t("t_unpublishHomework"), message: t("t_unpublishHomeworkBody"), ok: t("t_unpublish"), cancel: t("cancel"), destructive: false });
    if (!ok) return;
    try {
      const updated = await api.patch(`/homeworks/${id}`, { is_published: false });
      setHomework((prev) => ({ ...prev, ...updated, is_published: false }));
      toast(t("t_unpublished"), "success");
      refresh();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };

  return (
    <Screen
      title={homework?.title || t("t_homework")}
      onBack={() => navigation.goBack()}
      right={homework ? <IconButton icon="create-outline" label={t("t_editHomework")} onPress={() => navigation.navigate("NewHomework", { homework })} /> : null}
      footer={
        homework && !homework.is_published ? (
          <PrimaryButton tone="teal" icon="send" title={t("t_publishDraft")} busy={publishing} onPress={publish} />
        ) : missing && homework?.is_published ? (
          <PrimaryButton tone="teal" icon="notifications-outline" title={t("t_remindMissing", { count: missing })} busy={reminding} onPress={remind} />
        ) : null
      }
    >
      {error ? <Notice>{error}</Notice> : null}
      {!homework && !error ? <ActivityIndicator color={colors.blue} /> : null}
      {homework ? (
        <Card style={styles.info}>
          <Text style={styles.meta}>
            {[
              homework.group_name,
              due ? t("t_dueAt", { when: `${formatDayMonth(due, language)}, ${formatClock(due)}` }) : t("t_noDue"),
              homework.max_score ? t("t_maxScoreShort", { n: homework.max_score }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          {homework.description ? <Text style={styles.desc}>{homework.description}</Text> : null}
          <View style={styles.pills}>
            <Pill label={t("t_handedIn", { n: (homework.submitted_count || 0) + (homework.graded_count || 0), total: homework.total_students || 0 })} tone="blue" />
            {homework.graded_count ? <Pill label={`${t("t_graded")}: ${homework.graded_count}`} tone="teal" /> : null}
            {!homework.is_published ? <Pill label={t("t_draft")} tone="gray" /> : null}
          </View>
        </Card>
      ) : null}
      {rows ? (
        <Card style={styles.list}>
          {rows.map((r, i) => {
            const st = STATUS[r.status] || STATUS.submitted;
            const body = (
              <>
                <Avatar name={r.student_name} size={40} />
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {r.student_name}
                  </Text>
                  {r.score != null ? (
                    <Text style={styles.meta}>{t("t_scoreIs", { score: r.score, max: homework?.max_score || "—" })}</Text>
                  ) : null}
                </View>
                <Pill label={t(st.key)} tone={st.tone} dot={false} />
              </>
            );
            const style = [styles.row, i < rows.length - 1 && styles.rowLine];
            return r.id ? (
              <PressableScale key={r.student} scaleTo={0.98} onPress={() => navigation.navigate("Grade", { id: r.id })} style={style}>
                {body}
              </PressableScale>
            ) : (
              <View key={r.student} style={style}>
                {body}
              </View>
            );
          })}
        </Card>
      ) : null}
      {homework && rows ? (
        <View style={styles.manage}>
          {handed && homework.is_published ? (
            <Pressable onPress={unpublish} style={styles.manageBtn} accessibilityRole="button">
              <Ionicons name="eye-off-outline" size={18} color={colors.amber} />
              <Text style={[styles.manageText, { color: colors.amber }]}>{t("t_unpublish")}</Text>
            </Pressable>
          ) : null}
          {!handed ? (
            <Pressable onPress={remove} style={styles.manageBtn} accessibilityRole="button">
              <Ionicons name="trash-outline" size={18} color={colors.red} />
              <Text style={[styles.manageText, { color: colors.red }]}>{t("t_deleteHomework")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  info: { gap: space[2] },
  meta: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  desc: { ...type.bodySmall, color: c.textPrimary },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  name: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  manage: { flexDirection: "row", justifyContent: "center", gap: space[6], paddingVertical: space[2] },
  manageBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: space[2] },
  manageText: { ...type.bodySmall, fontFamily: "Inter_700Bold" },
});
