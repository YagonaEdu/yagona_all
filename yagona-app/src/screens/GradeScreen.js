import { Text, View } from "react-native";
import { Card, ListRow, Screen } from "../components/ui";
import { formatLongDate } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { scoreTone } from "./ProgressScreen";

export default function GradeScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const grade = route.params?.grade || {};
  const tone = scoreTone(grade.score || 0, grade.max || 100);

  return (
    <Screen title={t("grade")} onBack={navigation.goBack}>
      <View style={[styles.hero, { backgroundColor: colors[tone] }]}>
        <Text style={styles.score}>{grade.score}</Text>
        <Text style={styles.max}>{t("outOf", { max: grade.max || 100 })}</Text>
      </View>
      <Text style={styles.title}>{grade.title}</Text>
      <Card>
        <ListRow icon="calendar-outline" title={formatLongDate(new Date(grade.date), language)} right={null} />
        <ListRow icon="person-outline" title={grade.teacher || t("teacher")} right={null} last />
      </Card>
      {grade.comment ? (
        <Card style={styles.gap}>
          <Text style={styles.cardTitle}>{t("teacherComment")}</Text>
          <Text style={styles.body}>{grade.comment}</Text>
        </Card>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  hero: { alignItems: "center", paddingVertical: space[6], borderRadius: radius.xxl },
  score: { fontSize: 64, lineHeight: 72, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  max: { ...type.bodySmall, color: "rgba(255,255,255,0.9)" },
  title: { ...type.h2, color: c.textPrimary },
  gap: { gap: space[2] },
  cardTitle: { ...type.h3, color: c.textPrimary },
  body: { ...type.body, color: c.textPrimary },
});
