import { Text } from "react-native";
import { Avatar, Card, ListRow, Screen } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatLongDate } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";

export default function PersonalScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { sources, currentCenter } = useStudentHome();
  const student = sources?.student || {};
  const user = sources?.user || {};
  const name = student.full_name || user.name || "";
  const birth = student.birth_date || student.date_of_birth;

  return (
    <Screen title={t("personalData")} onBack={navigation.goBack}>
      <Card style={styles.head}>
        <Avatar name={name} size={80} />
        <Text style={styles.name}>{name || t("studentFallback")}</Text>
        {currentCenter?.tenant_name ? <Text style={styles.sub}>{currentCenter.tenant_name}</Text> : null}
      </Card>
      <Card>
        <ListRow icon="call-outline" title={student.phone || user.phone || "—"} subtitle={t("phone")} right={null} />
        <ListRow icon="mail-outline" title={student.email || user.email || "—"} subtitle="Email" right={null} />
        <ListRow
          icon="gift-outline"
          title={birth ? formatLongDate(new Date(birth), language) : "—"}
          subtitle={t("birthDate")}
          right={null}
          last
        />
      </Card>
      <Text style={styles.hint}>{t("personalHint")}</Text>
    </Screen>
  );
}

const makeStyles = (c) => ({
  head: { alignItems: "center", gap: space[2], paddingVertical: space[6] },
  name: { ...type.h2, color: c.textPrimary, textAlign: "center" },
  sub: { ...type.bodySmall, color: c.textSecondary },
  hint: { ...type.bodySmall, color: c.textSecondary, textAlign: "center" },
});
