// One library material: what it is, for whom, and the server's actions —
// open, edit, publish, archive, copy and delete.
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../../api";
import { Card, IconButton, IconTile, Notice, Pill, Screen, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { FadeIn } from "../../components/motion";
import { formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openWebLink } from "../../openLink";
import { space, type, useStyles, useTheme } from "../../theme";
import { confirmAction } from "../confirm";
import { useTeacher } from "../TeacherProvider";
import { MATERIAL_ICONS } from "./LibraryScreen";

export default function MaterialScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const id = route.params?.id;
  const [m, setM] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    api
      .get(`/materials/${id}`)
      .then((row) => {
        setM(row);
        setError(null);
      })
      .catch((e) => setError(e?.message || t("homeLoadError")));
  }, [id, t]);
  useFocusEffect(load);

  const act = async (key, path, message) => {
    setBusy(key);
    try {
      const row = await api.post(`/materials/${id}/${path}`);
      toast(message, "success");
      if (key === "duplicate") navigation.replace("Material", { id: row.id });
      else setM(row);
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  // A published material is archived by the server instead of being deleted.
  const remove = async () => {
    const ok = await confirmAction({ title: t("t_matDelete"), message: m.title, ok: t("t_delete"), cancel: t("cancel") });
    if (!ok) return;
    try {
      await api.delete(`/materials/${id}`);
      toast(t("t_deleted"), "success");
      navigation.goBack();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    }
  };

  const url = m?.link || m?.file;
  const where = m ? [view?.groupsById[m.group]?.name || view?.courseName(m.course) || t("t_matAllGroups"), m.topic, m.level].filter(Boolean).join(" · ") : "";

  return (
    <Screen
      title={m?.title || t("t_library")}
      onBack={() => navigation.goBack()}
      right={m ? <IconButton icon="create-outline" label={t("t_matEdit")} onPress={() => navigation.navigate("MaterialEdit", { material: m })} /> : null}
    >
      {error ? <Notice>{error}</Notice> : null}
      {!m && !error ? <Skeleton height={160} /> : null}
      {m ? (
        <FadeIn style={styles.gap}>
          <Card style={styles.gap}>
            <View style={styles.top}>
              <IconTile icon={MATERIAL_ICONS[m.material_type] || "document-outline"} tone={m.status === "published" ? "blue" : "gray"} size={44} />
              <View style={styles.flex}>
                <Text style={styles.title}>{m.title}</Text>
                <Text style={styles.sub}>{where}</Text>
              </View>
            </View>
            <View style={styles.pills}>
              <Pill
                label={t(m.status === "published" ? "t_matPublished" : m.status === "archived" ? "t_matArchived" : "t_draft")}
                tone={m.status === "published" ? "teal" : m.status === "archived" ? "amber" : "gray"}
                dot={m.status === "published"}
              />
              <Pill label={t(`t_matType_${m.material_type}`)} tone="blue" dot={false} />
              {m.created_at ? <Text style={styles.sub}>{formatDayMonth(new Date(m.created_at), language)}</Text> : null}
            </View>
            {m.description ? <Text style={styles.body}>{m.description}</Text> : null}
            {m.text_content ? <Text style={styles.body}>{m.text_content}</Text> : null}
          </Card>

          {url ? <PrimaryButton tone="teal" variant="outline" icon="open-outline" title={t("t_matOpen")} onPress={() => openWebLink(url)} /> : null}
          {m.status !== "published" ? (
            <PrimaryButton tone="teal" icon="send" title={t("t_matPublish")} busy={busy === "publish"} onPress={() => act("publish", "publish", t("t_matPublishedToast"))} />
          ) : null}

          <View style={styles.manage}>
            <Pressable onPress={() => act("duplicate", "duplicate", t("t_matCopied"))} style={styles.manageBtn} accessibilityRole="button" disabled={!!busy}>
              <Ionicons name="copy-outline" size={18} color={colors.teal} />
              <Text style={[styles.manageText, { color: colors.teal }]}>{t("t_matCopy")}</Text>
            </Pressable>
            {m.status === "published" ? (
              <Pressable onPress={() => act("archive", "archive", t("t_matArchivedToast"))} style={styles.manageBtn} accessibilityRole="button" disabled={!!busy}>
                <Ionicons name="archive-outline" size={18} color={colors.amber} />
                <Text style={[styles.manageText, { color: colors.amber }]}>{t("t_matArchive")}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={remove} style={styles.manageBtn} accessibilityRole="button">
                <Ionicons name="trash-outline" size={18} color={colors.red} />
                <Text style={[styles.manageText, { color: colors.red }]}>{t("t_matDelete")}</Text>
              </Pressable>
            )}
          </View>
        </FadeIn>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  gap: { gap: space[3] },
  top: { flexDirection: "row", alignItems: "center", gap: space[3] },
  title: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  body: { ...type.bodySmall, color: c.textPrimary },
  pills: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  manage: { flexDirection: "row", justifyContent: "center", gap: space[6], paddingVertical: space[2] },
  manageBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: space[2] },
  manageText: { ...type.bodySmall, fontFamily: "Inter_700Bold" },
});
