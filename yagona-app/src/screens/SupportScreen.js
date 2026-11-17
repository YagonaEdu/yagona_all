import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, ListRow, Screen } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles } from "../theme";

const FAQ = ["faqPassword", "faqPayment", "faqAbsence", "faqCenters"];

export default function SupportScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { currentCenter } = useStudentHome();
  const [open, setOpen] = useState(null);

  return (
    <Screen title={t("support")} onBack={navigation.goBack}>
      <Card>
        <ListRow
          icon="business-outline"
          tone="teal"
          title={t("askCenter")}
          subtitle={[currentCenter?.tenant_name, t("askCenterHint")].filter(Boolean).join(" · ")}
          right={null}
          last
        />
      </Card>
      <Text style={styles.label}>{t("faq")}</Text>
      {FAQ.map((key) => (
        <Pressable
          key={key}
          onPress={() => setOpen(open === key ? null : key)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === key }}
          style={styles.faq}
        >
          <Text style={styles.q}>{t(`${key}Q`)}</Text>
          {open === key ? <Text style={styles.a}>{t(`${key}A`)}</Text> : null}
        </Pressable>
      ))}
      <View style={styles.pad} />
    </Screen>
  );
}

const makeStyles = (c) => ({
  label: { ...type.h3, color: c.textPrimary, marginTop: space[2] },
  faq: { backgroundColor: c.surface, borderRadius: radius.l, padding: space[4], gap: space[2] },
  q: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  a: { ...type.bodySmall, color: c.textSecondary },
  pad: { height: space[4] },
});
