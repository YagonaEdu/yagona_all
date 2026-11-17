// Paste many words at once: one per line, "word;translation;example".
// The server skips words already in the list and reports lines it could not read.
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { api } from "../../api";
import { Card } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { FormShell } from "../components";

export default function VocabImportScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const listId = route.params?.list;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const lines = text.split("\n").filter((l) => l.trim()).length;

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await api.post(`/vocab-lists/${listId}/import`, { text });
      setResult(res);
      if (res.created) toast(t("t_vocabImported", { count: res.created }), "success");
      if (!res.errors?.length) {
        navigation.goBack();
        return;
      }
      // Keep only the lines that failed, so they can be fixed and sent again.
      const bad = new Set(res.errors.map((e) => e.line));
      setText(
        text
          .split("\n")
          .filter((_, i) => bad.has(i + 1))
          .join("\n"),
      );
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormShell
      title={t("t_vocabPaste")}
      onClose={() => navigation.goBack()}
      footer={<PrimaryButton tone="teal" icon="cloud-upload-outline" title={t("t_vocabImport", { count: lines })} busy={busy} disabled={!lines} onPress={send} />}
    >
      <Card style={styles.help}>
        <Text style={styles.helpTitle}>{t("t_vocabPasteHow")}</Text>
        <Text style={styles.mono}>{"environment;окружающая среда\npollution;загрязнение;Air pollution is a problem.\nrecycle;перерабатывать"}</Text>
        <Text style={styles.sub}>{t("t_vocabPasteHint")}</Text>
      </Card>
      <View style={styles.box}>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t("t_vocabPastePlaceholder")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          accessibilityLabel={t("t_vocabPaste")}
        />
      </View>
      {result ? (
        <Card style={styles.result}>
          <Text style={styles.sub}>{t("t_vocabImportResult", { created: result.created, skipped: result.skipped })}</Text>
          {(result.errors || []).slice(0, 5).map((e) => (
            <Text key={e.line} style={styles.error}>
              {t("t_vocabImportLine", { n: e.line, error: e.error })}
            </Text>
          ))}
        </Card>
      ) : null}
    </FormShell>
  );
}

const makeStyles = (c) => ({
  help: { gap: space[2] },
  helpTitle: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary },
  mono: { fontFamily: "Inter_500Medium", fontSize: 13, lineHeight: 20, color: c.teal, backgroundColor: c.softGray, padding: space[3], borderRadius: radius.m },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  box: { borderRadius: radius.m, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, padding: space[3] },
  input: { ...type.body, color: c.textPrimary, minHeight: 200, textAlignVertical: "top", padding: 0 },
  result: { gap: space[1] },
  error: { ...type.caption, color: c.red },
});
