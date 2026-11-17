import { Text, View } from "react-native";
import { openWebLink } from "../openLink";
import { Card, EmptyState, IconTile, Pill, PrimaryButton, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";
import { MATERIAL_ICONS } from "./StudyScreen";

export default function MaterialScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { materials } = useStudy();
  const item = materials.find((row) => row.id === route.params?.id);

  if (!item) {
    return (
      <Screen title={t("material")} onBack={navigation.goBack}>
        <EmptyState icon="folder-open-outline" title={t("noMaterials")} />
      </Screen>
    );
  }

  const [icon, tone] = MATERIAL_ICONS[item.type] || MATERIAL_ICONS.file;

  return (
    <Screen
      title={t("material")}
      onBack={navigation.goBack}
      footer={
        item.url ? (
          <PrimaryButton
            title={item.type === "link" || item.type === "video" ? t("open") : t("download")}
            icon={item.type === "link" || item.type === "video" ? "open-outline" : "download-outline"}
            onPress={() => openWebLink(item.url)}
          />
        ) : null
      }
    >
      <View style={styles.hero}>
        <IconTile icon={icon} tone={tone} size={72} />
        <Text style={styles.title}>{item.title}</Text>
        <View style={styles.pills}>
          {item.courseName ? <Pill label={item.courseName} tone="blue" /> : null}
          {item.meta ? <Pill label={item.meta} tone="gray" dot={false} /> : null}
        </View>
      </View>
      <Card>
        <Text style={styles.body}>{item.text || t("materialNoPreview")}</Text>
      </Card>
    </Screen>
  );
}

const makeStyles = (c) => ({
  hero: { alignItems: "center", gap: space[3], paddingVertical: space[4] },
  title: { ...type.h1, color: c.textPrimary, textAlign: "center" },
  pills: { flexDirection: "row", gap: space[2], flexWrap: "wrap", justifyContent: "center" },
  body: { ...type.body, color: c.textPrimary },
});
