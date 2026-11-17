// 6.5 «Объявление» (Figma): a message to one of my groups. Students see it
// in their notifications.
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Field, IconButton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles } from "../../theme";
import { Caption } from "../components";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export default function AnnouncementScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const groups = view?.groups || [];
  const [group, setGroup] = useState(route.params?.group || groups[0]?.id || null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  // 4.5 «Написать»: a message to one student instead of the whole group.
  const studentId = route.params?.student || null;
  const students = studentId ? 1 : group ? view?.roster(group).length || 0 : 0;

  const send = async () => {
    const next = {};
    if (!group && !studentId) next.group = t("t_pickGroup");
    if (!title.trim()) next.title = t("t_titleRequired");
    if (!message.trim()) next.message = t("t_messageRequired");
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await api.post("/notifications/send", {
        ...(studentId ? { recipient_type: "students", student_ids: [studentId] } : { recipient_type: "group", group_id: group }),
        title: title.trim(),
        message: message.trim(),
        category: "announcement",
      });
      toast(t("t_announcementSent"), "success");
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
        <IconButton icon="close" onPress={() => navigation.goBack()} label={t("close")} />
        <Text style={styles.title}>{studentId ? t("t_messageTo") : t("t_announcement")}</Text>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Caption title={studentId ? t("t_recipient") : t("t_group")} />
          <View style={styles.wrap}>
            {studentId ? (
              <View style={[styles.chip, styles.chipOn]}>
                <Text style={[styles.chipText, styles.chipTextOn]}>{route.params?.studentName || view?.studentsById[studentId]?.full_name}</Text>
              </View>
            ) : (
              groups.map((g) => (
                <Pressable key={g.id} onPress={() => setGroup(g.id)} style={[styles.chip, group === g.id && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: group === g.id }}>
                  <Text style={[styles.chipText, group === g.id && styles.chipTextOn]}>{g.name}</Text>
                </Pressable>
              ))
            )}
          </View>
          {errors.group ? <Text style={styles.error}>{errors.group}</Text> : null}
          <Field label={t("t_titleLabel")} value={title} onChangeText={setTitle} placeholder={t("t_announceTitlePlaceholder")} error={errors.title} />
          <Field label={t("t_messageLabel")} value={message} onChangeText={setMessage} placeholder={t("t_announceTextPlaceholder")} error={errors.message} multiline />
        </ScrollView>
        <View style={styles.footer}>
          <PrimaryButton tone="teal" icon="send" title={students ? t("t_sendTo", { count: students }) : t("t_send")} busy={busy} onPress={send} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  header: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  title: { ...type.h2, color: c.textPrimary },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingBottom: space[6], gap: space[3] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: { paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radius.m, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.navy, borderColor: c.navy },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: "#FFFFFF" },
  error: { ...type.caption, color: c.error },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3] },
});
