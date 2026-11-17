// New word list, or the name, level, description and group of an existing one.
// A list for a group is seen by that group; without a group, by the course.
import { useState } from "react";
import { Text } from "react-native";
import { api } from "../../api";
import { Field } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { type, useStyles } from "../../theme";
import { Caption, ChoiceChips, FormShell } from "../components";
import { useTeacher } from "../TeacherProvider";

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];

export default function VocabListEditScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const list = route.params?.list || null;
  const groups = view?.groups || [];
  const [title, setTitle] = useState(list?.title || "");
  const [level, setLevel] = useState(list?.level || "");
  const [description, setDescription] = useState(list?.description || "");
  const [group, setGroup] = useState(list ? list.group : route.params?.group || groups[0]?.id || null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) {
      setError(t("t_titleRequired"));
      return;
    }
    setBusy(true);
    try {
      const body = { title: title.trim(), level, description: description.trim(), group };
      if (list) {
        await api.patch(`/vocab-lists/${list.id}`, body);
        toast(t("t_saved"), "success");
        navigation.goBack();
      } else {
        const created = await api.post("/vocab-lists", { ...body, is_published: false });
        toast(t("t_vocabCreated"), "success");
        navigation.replace("VocabList", { id: created.id });
      }
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormShell
      title={list ? t("t_vocabEdit") : t("t_newVocabList")}
      onClose={() => navigation.goBack()}
      footer={<PrimaryButton tone="teal" icon="checkmark" title={list ? t("t_save") : t("t_vocabCreate")} busy={busy} onPress={save} />}
    >
      <Field label={t("t_titleLabel")} value={title} onChangeText={setTitle} placeholder={t("t_vocabTitlePlaceholder")} error={error} leftIcon="book-outline" />
      <Caption title={t("t_group")} />
      <ChoiceChips options={groups.map((g) => ({ value: g.id, label: g.name }))} value={group} onChange={setGroup} />
      <Text style={styles.hint}>{t("t_vocabGroupHint")}</Text>
      <Caption title={t("t_vocabLevel")} />
      <ChoiceChips options={[{ value: "", label: "—" }, ...LEVELS.map((l) => ({ value: l, label: l }))]} value={level} onChange={setLevel} />
      <Field label={t("t_description")} value={description} onChangeText={setDescription} placeholder={t("t_vocabDescPlaceholder")} multiline />
    </FormShell>
  );
}

const makeStyles = (c) => ({
  hint: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
