import { useState } from "react";
import { Text } from "react-native";
import { Card, Field, ListRow, Notice, PrimaryButton, Screen } from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";

// The backend links a student to another center when that center adds them by
// phone, so this screen explains the flow and collects an invite code for later.
export default function AddCenterScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const [code, setCode] = useState("");
  const [info, setInfo] = useState("");

  return (
    <Screen
      title={t("addCenter")}
      onBack={navigation.goBack}
      footer={<PrimaryButton title={t("connect")} disabled={code.trim().length < 4} onPress={() => setInfo(t("addCenterPending"))} />}
    >
      <Text style={styles.lead}>{t("addCenterLead")}</Text>
      <Field
        label={t("centerCode")}
        value={code}
        onChangeText={(value) => setCode(value.toUpperCase())}
        placeholder="YAG-1234"
        leftIcon="key-outline"
      />
      <Notice tone="info">{info}</Notice>
      <Card>
        <ListRow icon="qr-code-outline" title={t("scanQr")} subtitle={t("scanQrHint")} right={null} />
        <ListRow icon="call-outline" title={t("byPhone")} subtitle={t("byPhoneHint")} right={null} last />
      </Card>
      <Text style={styles.note}>{t("addCenterRelogin")}</Text>
    </Screen>
  );
}

const makeStyles = (c) => ({
  lead: { ...type.body, color: c.textSecondary },
  note: { ...type.bodySmall, color: c.textSecondary, textAlign: "center", marginTop: space[2] },
});
