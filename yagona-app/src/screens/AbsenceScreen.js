import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, EmptyState, Field, IconTile, Notice, PrimaryButton, Screen } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatClock, formatLongDate } from "../home/formatters";
import { myLessons } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

const REASONS = ["reasonIll", "reasonFamily", "reasonTrip", "reasonOther"];

// «Я не приду»: the student warns the center about an absence ahead of time.
// The backend has no endpoint for this yet, so the request is confirmed locally.
export default function AbsenceScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { sources } = useStudentHome();
  const lesson = myLessons(sources).find((item) => item.id === route.params?.id);
  const [reason, setReason] = useState(REASONS[0]);
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <Screen title={t("wontCome")} onBack={navigation.goBack}>
        <EmptyState icon="checkmark-circle-outline" title={t("absenceSent")} body={t("absenceSentHint")} />
        <PrimaryButton title={t("done")} onPress={navigation.goBack} />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("wontCome")}
      onBack={navigation.goBack}
      footer={<PrimaryButton title={t("sendToTeacher")} icon="send-outline" onPress={() => setSent(true)} />}
    >
      {lesson ? (
        <Card style={styles.lesson}>
          <IconTile icon="calendar-outline" />
          <View style={styles.flex}>
            <Text style={styles.lessonTitle}>{lesson.courseName}</Text>
            <Text style={styles.lessonSub}>
              {formatLongDate(lesson.startsAt, language)} · {formatClock(lesson.startsAt)}
            </Text>
          </View>
        </Card>
      ) : null}

      <Text style={styles.label}>{t("reason")}</Text>
      <View style={styles.reasons}>
        {REASONS.map((key) => {
          const active = key === reason;
          return (
            <Pressable
              key={key}
              onPress={() => setReason(key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              style={[styles.reason, active && styles.reasonOn]}
            >
              <Ionicons
                name={active ? "radio-button-on" : "radio-button-off"}
                size={20}
                color={active ? colors.blue : colors.textSecondary}
              />
              <Text style={styles.reasonText}>{t(key)}</Text>
            </Pressable>
          );
        })}
      </View>

      <Field
        label={t("commentForTeacher")}
        value={comment}
        onChangeText={setComment}
        placeholder={t("commentPlaceholder")}
        multiline
      />
      <Notice tone="info">{t("absenceInfo")}</Notice>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  lesson: { flexDirection: "row", alignItems: "center", gap: space[3] },
  lessonTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  lessonSub: { fontSize: 13, color: c.textSecondary, fontFamily: "Inter_400Regular" },
  label: { ...type.h3, color: c.textPrimary },
  reasons: { gap: space[2] },
  reason: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 52,
    paddingHorizontal: space[4],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  reasonOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  reasonText: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
});
