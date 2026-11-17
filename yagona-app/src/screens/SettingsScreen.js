import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { Card, ListRow, Screen, Segmented } from "../components/ui";
import { LANGUAGES } from "../i18n/translations";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../theme";

export default function SettingsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors, mode, setMode } = useTheme();
  const { t, language, setLanguage } = useLanguage();
  const [push, setPush] = useState({ lessons: true, assignments: true, grades: true, payments: true, quiet: true });

  const toggle = (key) => setPush((prev) => ({ ...prev, [key]: !prev[key] }));
  const switchProps = (key) => ({
    value: push[key],
    onValueChange: () => toggle(key),
    trackColor: { true: colors.blue, false: colors.track },
    thumbColor: "#FFFFFF",
    activeThumbColor: "#FFFFFF",
  });

  return (
    <Screen title={t("settings")} onBack={navigation.goBack}>
      <Text style={styles.label}>{t("theme")}</Text>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: "light", label: t("themeLight") },
          { value: "dark", label: t("themeDark") },
          { value: "system", label: t("themeSystem") },
        ]}
      />

      <Text style={styles.label}>{t("languageTitle")}</Text>
      <Segmented
        value={language}
        onChange={setLanguage}
        options={LANGUAGES.map((item) => ({ value: item.code, label: item.nativeName }))}
      />

      <Text style={styles.label}>{t("notifications")}</Text>
      <Card>
        <ListRow icon="calendar-outline" title={t("pushLessons")} right={<Switch {...switchProps("lessons")} />} />
        <ListRow icon="document-text-outline" title={t("pushAssignments")} right={<Switch {...switchProps("assignments")} />} />
        <ListRow icon="star-outline" title={t("pushGrades")} right={<Switch {...switchProps("grades")} />} />
        <ListRow icon="wallet-outline" title={t("pushPayments")} right={<Switch {...switchProps("payments")} />} />
        <ListRow
          icon="moon-outline"
          title={t("quietHours")}
          subtitle={t("quietHoursSub")}
          right={<Switch {...switchProps("quiet")} />}
          last
        />
      </Card>
      <View style={styles.version}>
        <Text style={styles.versionText}>Yagona · 1.0.0</Text>
      </View>
    </Screen>
  );
}

const makeStyles = (c) => ({
  label: { ...type.h3, color: c.textPrimary, marginTop: space[2] },
  version: { alignItems: "center", marginTop: space[4] },
  versionText: { ...type.caption, color: c.textMuted },
});
