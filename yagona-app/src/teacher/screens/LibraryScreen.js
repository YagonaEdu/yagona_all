// 8.3 «Библиотека» (Figma): the teacher's materials from the server, by status.
// «+» adds a material; a tap opens it with its actions.
import { useCallback, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import { Card, Chips, EmptyState, IconButton, ListRow, Notice, Pill, Screen, Skeleton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useLanguage } from "../../i18n/LanguageContext";
import { getAll } from "../data";
import { useTeacher } from "../TeacherProvider";

export const MATERIAL_ICONS = {
  text: "document-text-outline",
  video: "play-circle-outline",
  audio: "musical-notes-outline",
  link: "link-outline",
  file: "document-attach-outline",
  pdf: "document-outline",
};
const STATUS_TONE = { published: "teal", draft: "gray", archived: "amber" };

export default function LibraryScreen({ navigation }) {
  const { t } = useLanguage();
  const { view } = useTeacher();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState("all");

  const load = useCallback(() => {
    getAll("/materials?ordering=-created_at")
      .then((rows) => {
        setItems(rows);
        setError(null);
      })
      .catch((e) => setError(e?.message || t("homeLoadError")));
  }, [t]);
  useFocusEffect(load);

  const shown = (items || []).filter((m) => status === "all" || m.status === status);
  const count = (s) => (items || []).filter((m) => m.status === s).length;
  const options = [
    { value: "all", label: t("t_allMaterials") },
    { value: "published", label: `${t("t_matPublished")} · ${count("published")}` },
    { value: "draft", label: `${t("t_draft")} · ${count("draft")}` },
    ...(count("archived") ? [{ value: "archived", label: `${t("t_matArchived")} · ${count("archived")}` }] : []),
  ];

  return (
    <Screen
      title={t("t_library")}
      onBack={() => navigation.goBack()}
      right={<IconButton icon="add" label={t("t_newMaterial")} onPress={() => navigation.navigate("MaterialEdit")} />}
    >
      {error ? <Notice>{error}</Notice> : null}
      {!items && !error ? <Skeleton height={120} /> : null}
      {items?.length ? <Chips options={options} value={status} onChange={setStatus} /> : null}
      {items && !items.length ? (
        <>
          <EmptyState icon="layers-outline" title={t("t_libraryEmpty")} body={t("t_libraryEmptyBody")} />
          <PrimaryButton tone="teal" icon="add" title={t("t_newMaterial")} onPress={() => navigation.navigate("MaterialEdit")} />
        </>
      ) : null}
      {shown.length ? (
        <Card>
          {shown.map((m, i) => {
            const where = [view?.groupsById[m.group]?.name || view?.courseName(m.course), m.topic, m.level].filter(Boolean).join(" · ");
            return (
              <ListRow
                key={m.id}
                icon={MATERIAL_ICONS[m.material_type] || "document-outline"}
                tone={m.status === "published" ? "blue" : "gray"}
                title={m.title}
                subtitle={where || m.description}
                right={m.status !== "published" ? <Pill label={t(m.status === "archived" ? "t_matArchived" : "t_draft")} tone={STATUS_TONE[m.status]} dot={false} /> : undefined}
                onPress={() => navigation.navigate("Material", { id: m.id })}
                last={i === shown.length - 1}
              />
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}
