// Add a library material or change one: a link, a video, a text, or a file
// (a photo from the phone). It can be published to a group or kept as a draft.
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { api } from "../../api";
import { Field } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, ChoiceChips, FormShell } from "../components";
import { useTeacher } from "../TeacherProvider";

const TYPES = ["link", "video", "text", "file"];
const LEVELS = ["A1", "A2", "B1", "B2", "C1"];

export default function MaterialEditScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const material = route.params?.material || null;
  const groups = view?.groups || [];
  const [title, setTitle] = useState(material?.title || "");
  const [kind, setKind] = useState(material ? (material.material_type === "pdf" ? "file" : material.material_type) : "link");
  const [group, setGroup] = useState(material ? material.group : groups[0]?.id || null);
  const [link, setLink] = useState(material?.link || "");
  const [text, setText] = useState(material?.text_content || "");
  const [description, setDescription] = useState(material?.description || "");
  const [topic, setTopic] = useState(material?.topic || "");
  const [level, setLevel] = useState(material?.level || "");
  const [photo, setPhoto] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const pick = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast(t("noPhotoPermission"), "error");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (!result.canceled) setPhoto(result.assets[0]);
    } catch {
      toast(t("photoFailed"), "error");
    }
  };

  const save = async (publish) => {
    const next = {};
    if (!title.trim()) next.title = t("t_titleRequired");
    if ((kind === "link" || kind === "video") && !/^https?:\/\//i.test(link.trim())) next.link = t("t_matNeedLink");
    if (kind === "text" && !text.trim()) next.text = t("t_matNeedText");
    if (kind === "file" && !photo && !material?.file) next.file = t("t_matNeedFile");
    setErrors(next);
    if (Object.keys(next).length) return;

    const course = view?.groupsById[group]?.course || material?.course || null;
    const fields = {
      title: title.trim(),
      material_type: kind,
      group: group || "",
      course: course || "",
      description: description.trim(),
      topic: topic.trim(),
      level,
      link: kind === "link" || kind === "video" ? link.trim() : "",
      text_content: kind === "text" ? text.trim() : "",
      is_published: publish,
    };
    setBusy(true);
    try {
      let body = { ...fields, group: group || null, course: course || null };
      // A new photo goes as a multipart form; everything else as JSON.
      if (photo) {
        body = new FormData();
        Object.entries(fields).forEach(([k, v]) => body.append(k, typeof v === "boolean" ? String(v) : v));
        const name = photo.fileName || `photo-${Date.now()}.jpg`;
        if (typeof window !== "undefined" && photo.uri.startsWith("blob:")) {
          body.append("file", await (await fetch(photo.uri)).blob(), name);
        } else {
          body.append("file", { uri: photo.uri, name, type: photo.mimeType || "image/jpeg" });
        }
      }
      const saved = material ? await api.patch(`/materials/${material.id}`, body) : await api.post("/materials", body);
      toast(publish ? t("t_matPublishedToast") : t("t_saved"), "success");
      if (material) navigation.goBack();
      else navigation.replace("Material", { id: saved.id });
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const published = material?.status === "published";

  return (
    <FormShell
      title={material ? t("t_matEdit") : t("t_newMaterial")}
      onClose={() => navigation.goBack()}
      footer={
        <>
          <PrimaryButton tone="teal" icon={published ? "checkmark" : "send"} title={published ? t("t_save") : t("t_matPublish")} busy={busy} onPress={() => save(true)} />
          {!published ? (
            <Pressable onPress={() => save(false)} disabled={busy} style={styles.secondary} accessibilityRole="button">
              <Text style={styles.secondaryText}>{t("t_exSaveDraft")}</Text>
            </Pressable>
          ) : null}
        </>
      }
    >
      <Field label={t("t_titleLabel")} value={title} onChangeText={setTitle} placeholder={t("t_matTitlePlaceholder")} error={errors.title} leftIcon="bookmark-outline" />
      <Caption title={t("t_matKind")} />
      <ChoiceChips options={TYPES.map((k) => ({ value: k, label: t(`t_matType_${k}`) }))} value={kind} onChange={setKind} />
      {kind === "link" || kind === "video" ? (
        <Field label={t("t_link")} value={link} onChangeText={setLink} placeholder="https://" keyboardType="url" leftIcon="link-outline" error={errors.link} />
      ) : null}
      {kind === "text" ? <Field label={t("t_matText")} value={text} onChangeText={setText} placeholder={t("t_matTextPlaceholder")} multiline error={errors.text} /> : null}
      {kind === "file" ? (
        <View style={styles.gap}>
          <Pressable onPress={pick} style={styles.pick} accessibilityRole="button">
            {photo ? <Image source={{ uri: photo.uri }} style={styles.thumb} /> : <Ionicons name="image-outline" size={22} color={colors.teal} />}
            <Text style={styles.pickText} numberOfLines={1}>
              {photo ? photo.fileName || t("t_matPhotoPicked") : material?.file ? t("t_matReplaceFile") : t("t_matPickPhoto")}
            </Text>
          </Pressable>
          {errors.file ? <Text style={styles.error}>{errors.file}</Text> : null}
          <Text style={styles.hint}>{t("t_matFileHint")}</Text>
        </View>
      ) : null}

      <Caption title={t("t_group")} />
      <ChoiceChips options={[...groups.map((g) => ({ value: g.id, label: g.name })), { value: null, label: t("t_matAllGroups") }]} value={group} onChange={setGroup} />
      <Field label={t("t_matTopic")} value={topic} onChangeText={setTopic} placeholder={t("t_matTopicPlaceholder")} />
      <Caption title={t("t_vocabLevel")} />
      <ChoiceChips options={[{ value: "", label: "—" }, ...LEVELS.map((l) => ({ value: l, label: l }))]} value={level} onChange={setLevel} />
      <Field label={t("t_description")} value={description} onChangeText={setDescription} placeholder={t("t_descriptionPlaceholder")} multiline />
    </FormShell>
  );
}

const makeStyles = (c) => ({
  gap: { gap: space[2] },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[3],
    borderRadius: radius.m,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.teal,
    backgroundColor: c.surface,
  },
  pickText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.teal, flex: 1 },
  thumb: { width: 44, height: 44, borderRadius: radius.s },
  hint: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  error: { ...type.caption, color: c.red },
  secondary: { alignItems: "center", paddingVertical: space[2] },
  secondaryText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.teal },
});
