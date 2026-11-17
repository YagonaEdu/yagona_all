// 6.2 «Новое задание» (Figma): group, title, description, photos/link,
// due date, max score, «Принимать после срока», one «Опубликовать».
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useMemo, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Card, Field, IconButton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption } from "../components";
import { addDays } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 0, 0);
  return d;
}

export default function NewHomeworkScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view, refresh } = useTeacher();
  const groups = view?.groups || [];
  // Editing an existing homework fills the same form; attachments already on
  // the server are listed and can be removed.
  const editing = route.params?.homework || null;
  const [group, setGroup] = useState(editing?.group || route.params?.group || groups[0]?.id || null);
  const [title, setTitle] = useState(editing?.title || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [due, setDue] = useState(editing ? "keep" : "week");
  const [maxScore, setMaxScore] = useState(editing ? (editing.max_score == null ? "" : String(editing.max_score)) : "100");
  const [allowLate, setAllowLate] = useState(editing ? editing.allow_late : true);
  const [existing, setExisting] = useState(editing?.attachments || []);
  const [removed, setRemoved] = useState([]);
  const [photos, setPhotos] = useState([]);
  const [link, setLink] = useState("");
  const [showLink, setShowLink] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const now = new Date();
  const next = group ? view?.nextLessonOf(group) : null;
  const dueOptions = useMemo(() => {
    const list = [];
    if (editing) {
      const kept = editing.due_at ? new Date(editing.due_at) : null;
      list.push({ key: "keep", label: kept ? formatDayMonth(kept, language) : t("t_noDue"), date: kept });
    }
    list.push({ key: "tomorrow", label: t("t_tomorrow"), date: endOfDay(addDays(now, 1)) });
    if (next) list.push({ key: "next", label: formatDayMonth(next.startsAt, language), date: next.startsAt });
    list.push({ key: "week", label: t("t_inWeek"), date: endOfDay(addDays(now, 7)) });
    list.push({ key: "none", label: t("t_noDue"), date: null });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, language, t]);
  const students = group ? view?.roster(group).length || 0 : 0;

  const addPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast(t("noPhotoPermission"), "error");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsMultipleSelection: true });
      if (!result.canceled) setPhotos((prev) => [...prev, ...result.assets.map((a) => a.uri)]);
    } catch {
      toast(t("photoFailed"), "error");
    }
  };

  const publish = async () => {
    const next = {};
    if (!group) next.group = t("t_pickGroup");
    if (!title.trim()) next.title = t("t_titleRequired");
    const max = maxScore.trim() ? Number(maxScore) : null;
    if (max != null && (!Number.isInteger(max) || max < 1)) next.max = t("t_scoreInvalid");
    setErrors(next);
    if (Object.keys(next).length) return;
    const option = dueOptions.find((o) => o.key === due) || dueOptions[dueOptions.length - 1];
    setBusy(true);
    try {
      const fields = {
        group,
        title: title.trim(),
        description: description.trim(),
        due_at: option.date ? option.date.toISOString() : null,
        max_score: max,
        allow_late: allowLate,
      };
      const created = editing
        ? await api.patch(`/homeworks/${editing.id}`, fields)
        : await api.post("/homeworks", {
            ...fields,
            lesson: route.params?.lesson && route.params?.group === group ? route.params.lesson : null,
            is_published: true,
          });
      for (const attachmentId of removed) {
        await api.delete(`/homeworks/${created.id}/attachments/${attachmentId}`);
      }
      for (const [index, uri] of photos.entries()) {
        const form = new FormData();
        form.append("file", { uri, name: `photo-${index + 1}.jpg`, type: "image/jpeg" });
        await api.post(`/homeworks/${created.id}/attachments`, form);
      }
      if (link.trim()) {
        await api.post(`/homeworks/${created.id}/attachments`, { url: link.trim() });
      }
      toast(editing ? t("t_saved") : t("t_published"), "success");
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
        <IconButton icon="close" onPress={() => navigation.goBack()} label={t("close")} />
        <Text style={styles.title}>{editing ? t("t_editHomework") : t("t_newHomework")}</Text>
      </View>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Caption title={t("t_group")} />
          <View style={styles.wrap}>
            {groups.map((g) => (
              <Pressable key={g.id} onPress={() => setGroup(g.id)} style={[styles.chip, group === g.id && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: group === g.id }}>
                <Text style={[styles.chipText, group === g.id && styles.chipTextOn]}>{g.name}</Text>
              </Pressable>
            ))}
          </View>
          {errors.group ? <Text style={styles.error}>{errors.group}</Text> : null}

          <Field label={t("t_titleLabel")} value={title} onChangeText={setTitle} placeholder={t("t_titlePlaceholder")} error={errors.title} leftIcon="bookmark-outline" />
          <Field label={t("t_description")} value={description} onChangeText={setDescription} placeholder={t("t_descriptionPlaceholder")} multiline />

          <Caption title={t("t_attachments")} />
          <View style={styles.attachRow}>
            <AttachButton icon="image-outline" label={t("t_photo")} onPress={addPhoto} />
            <AttachButton icon="link-outline" label={t("t_link")} onPress={() => setShowLink(true)} />
          </View>
          {photos.length ? (
            <View style={styles.wrap}>
              {photos.map((uri) => (
                <Pressable key={uri} onPress={() => setPhotos((p) => p.filter((x) => x !== uri))} accessibilityLabel={t("t_removePhoto")}>
                  <Image source={{ uri }} style={styles.thumb} />
                  <View style={styles.thumbX}>
                    <Ionicons name="close" size={12} color="#FFFFFF" />
                  </View>
                </Pressable>
              ))}
            </View>
          ) : null}
          {existing.length ? (
            <View style={styles.wrap}>
              {existing.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    setExisting((prev) => prev.filter((x) => x.id !== a.id));
                    setRemoved((prev) => [...prev, a.id]);
                  }}
                  style={styles.oldFile}
                  accessibilityRole="button"
                  accessibilityLabel={t("t_removeAttachment")}
                >
                  <Ionicons name={a.url ? "link-outline" : "document-attach-outline"} size={16} color={colors.textSecondary} />
                  <Text style={styles.oldFileText} numberOfLines={1}>
                    {a.title || a.original_name || a.url || t("t_attachments")}
                  </Text>
                  <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {showLink ? <Field value={link} onChangeText={setLink} placeholder="https://" keyboardType="url" leftIcon="link-outline" /> : null}

          <Caption title={t("t_due")} />
          <View style={styles.wrap}>
            {dueOptions.map((o) => (
              <Pressable key={o.key} onPress={() => setDue(o.key)} style={[styles.chip, due === o.key && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ selected: due === o.key }}>
                <Text style={[styles.chipText, due === o.key && styles.chipTextOn]}>{o.label}</Text>
              </Pressable>
            ))}
          </View>

          <Card style={styles.settings}>
            <View style={[styles.setRow, styles.setLine]}>
              <Text style={[styles.setTitle, styles.flex]}>{t("t_maxScore")}</Text>
              <TextInput
                value={maxScore}
                onChangeText={(v) => setMaxScore(v.replace(/\D/g, "").slice(0, 4))}
                keyboardType="number-pad"
                style={styles.scoreInput}
                placeholder="—"
                placeholderTextColor={colors.textMuted}
                accessibilityLabel={t("t_maxScore")}
              />
            </View>
            {errors.max ? <Text style={styles.error}>{errors.max}</Text> : null}
            <View style={styles.setRow}>
              <View style={styles.flex}>
                <Text style={styles.setTitle}>{t("t_allowLate")}</Text>
                <Text style={styles.setSub}>{t("t_allowLateSub")}</Text>
              </View>
              <Switch value={allowLate} onValueChange={setAllowLate} trackColor={{ true: colors.blue, false: colors.track }} thumbColor="#FFFFFF" />
            </View>
          </Card>
        </ScrollView>
        <View style={styles.footer}>
          <PrimaryButton
            tone="teal"
            title={editing ? t("t_save") : students ? t("t_publishFor", { count: students }) : t("t_publish")}
            busy={busy}
            onPress={publish}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AttachButton({ icon, label, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.attach, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={colors.textPrimary} />
      <Text style={styles.attachText}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (c) => ({
  oldFile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.m,
    backgroundColor: c.softGray,
  },
  oldFileText: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.textPrimary, flexShrink: 1 },
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  header: { ...COLUMN, flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingVertical: space[2] },
  title: { ...type.h2, color: c.textPrimary },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingBottom: space[6], gap: space[3] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  chipOn: { backgroundColor: c.navy, borderColor: c.navy },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: "#FFFFFF" },
  error: { ...type.caption, color: c.error },
  attachRow: { flexDirection: "row", gap: space[2] },
  attach: { flex: 1, alignItems: "center", gap: 4, paddingVertical: space[3], borderRadius: radius.l, backgroundColor: c.softGray },
  attachText: { ...type.caption, color: c.textPrimary },
  thumb: { width: 64, height: 64, borderRadius: radius.m },
  thumbX: {
    position: "absolute",
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  settings: { padding: 0, overflow: "hidden" },
  setRow: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3] },
  setLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  setTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  setSub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  scoreInput: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary, width: 72, flexGrow: 0, flexShrink: 0, textAlign: "right", padding: 0 },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3] },
});
