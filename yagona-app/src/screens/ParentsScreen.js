import { Text, View } from "react-native";
import { Avatar, Card, DemoNote, EmptyState, ListRow, Pill, PrimaryButton, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";

// Parent access: a parent sees attendance, grades and payments of the child.
export default function ParentsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { parents, demo } = useStudy();

  return (
    <Screen title={t("parents")} onBack={navigation.goBack} footer={<PrimaryButton title={t("inviteParent")} icon="person-add-outline" disabled />}>
      {demo ? <DemoNote /> : null}
      <Text style={styles.lead}>{t("parentsLead")}</Text>
      {!parents.length ? <EmptyState icon="people-outline" title={t("noParents")} /> : null}
      {parents.map((parent) => (
        <Card key={parent.id} style={styles.card}>
          <View style={styles.row}>
            <Avatar name={parent.name} size={48} />
            <View style={styles.flex}>
              <Text style={styles.name}>{parent.name}</Text>
              <Text style={styles.sub}>
                {[relationLabel(t, parent.relation), parent.phone].filter(Boolean).join(" · ")}
              </Text>
            </View>
            {parent.connected ? <Pill label={t("connected")} tone="teal" /> : null}
          </View>
        </Card>
      ))}
      <Card>
        <Text style={[styles.name, styles.mb]}>{t("parentSees")}</Text>
        <ListRow icon="checkmark-circle-outline" title={t("attendance")} right={null} />
        <ListRow icon="star-outline" title={t("grades")} right={null} />
        <ListRow icon="wallet-outline" title={t("payment")} right={null} last />
      </Card>
    </Screen>
  );
}

// Server sends codes like "father"; the demo already has a readable word.
function relationLabel(t, relation) {
  if (!relation) return "";
  const key = `rel_${relation}`;
  const text = t(key);
  return text === key ? relation : text;
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  lead: { ...type.bodySmall, color: c.textSecondary },
  card: { gap: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3] },
  name: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  mb: { marginBottom: space[3] },
});
