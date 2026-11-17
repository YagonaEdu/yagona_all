// Add one word to a list, or change or delete it: word, translation,
// transcription and an example sentence.
import { useState } from "react";
import { Pressable, Text } from "react-native";
import { api } from "../../api";
import { Field } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles } from "../../theme";
import { FormShell } from "../components";
import { confirmAction } from "../confirm";

export default function VocabWordEditScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const toast = useToast();
  const listId = route.params?.list;
  const word = route.params?.word || null;
  const [term, setTerm] = useState(word?.term || "");
  const [translation, setTranslation] = useState(word?.translation || "");
  const [transcription, setTranscription] = useState(word?.transcription || "");
  const [example, setExample] = useState(word?.example || "");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);

  const body = () => ({ term: term.trim(), translation: translation.trim(), transcription: transcription.trim(), example: example.trim() });

  const valid = () => {
    const next = {};
    if (!term.trim()) next.term = t("t_vocabNeedTerm");
    if (!translation.trim()) next.translation = t("t_vocabNeedTranslation");
    setErrors(next);
    return !Object.keys(next).length;
  };

  // Saving a new word keeps the form open and empty, so many words go in one after another.
  const save = async () => {
    if (!valid()) return;
    setBusy(true);
    try {
      if (word) {
        await api.patch(`/vocab-lists/${listId}/words/${word.id}`, body());
        toast(t("t_saved"), "success");
        navigation.goBack();
      } else {
        await api.post(`/vocab-lists/${listId}/words`, body());
        setAdded((n) => n + 1);
        toast(t("t_vocabWordAdded", { term: term.trim() }), "success");
        setTerm("");
        setTranslation("");
        setTranscription("");
        setExample("");
      }
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({ title: t("t_vocabDeleteWord"), message: word.term, ok: t("t_delete"), cancel: t("cancel") });
    if (!ok) return;
    try {
      await api.delete(`/vocab-lists/${listId}/words/${word.id}`);
      toast(t("t_deleted"), "success");
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };

  return (
    <FormShell
      title={word ? t("t_vocabEditWord") : t("t_vocabAddWord")}
      sub={added ? t("t_vocabAddedN", { count: added }) : null}
      onClose={() => navigation.goBack()}
      footer={
        <>
          <PrimaryButton tone="teal" icon={word ? "checkmark" : "add"} title={word ? t("t_save") : t("t_vocabSaveNext")} busy={busy} onPress={save} />
          {word ? (
            <Pressable onPress={remove} style={styles.danger} accessibilityRole="button">
              <Text style={styles.dangerText}>{t("t_vocabDeleteWord")}</Text>
            </Pressable>
          ) : null}
        </>
      }
    >
      <Field label={t("t_vocabTerm")} value={term} onChangeText={setTerm} placeholder="environment" error={errors.term} />
      <Field label={t("t_vocabTranslation")} value={translation} onChangeText={setTranslation} placeholder={t("t_vocabTranslationPlaceholder")} error={errors.translation} />
      <Field label={t("t_vocabTranscription")} value={transcription} onChangeText={setTranscription} placeholder="[ɪnˈvaɪrənmənt]" />
      <Field label={t("t_vocabExample")} value={example} onChangeText={setExample} placeholder={t("t_vocabExamplePlaceholder")} multiline />
    </FormShell>
  );
}

const makeStyles = (c) => ({
  danger: { alignItems: "center", paddingVertical: space[2] },
  dangerText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.red },
});
