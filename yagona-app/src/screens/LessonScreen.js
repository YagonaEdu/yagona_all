import { Text, View } from "react-native";
import { openLink } from "../openLink";
import { Card, EmptyState, ListRow, Pill, PrimaryButton, Screen } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatClock, formatLongDate, telUrl, telegramUrl } from "../home/formatters";
import { lessonBadge, myLessons } from "../home/lessons";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";

export default function LessonScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { sources } = useStudentHome();
  const lesson = myLessons(sources).find((item) => item.id === route.params?.id);
  const now = new Date();

  if (!lesson) {
    return (
      <Screen title={t("lesson")} onBack={navigation.goBack}>
        <EmptyState icon="calendar-outline" title={t("lessonNotFound")} />
      </Screen>
    );
  }

  const badge = lessonBadge(lesson, now, t);
  const upcoming = lesson.startsAt > now && !lesson.cancelled;
  const tel = telUrl(lesson.teacherPhone);
  const tg = telegramUrl(lesson.teacherPhone);

  return (
    <Screen
      title={t("lesson")}
      onBack={navigation.goBack}
      footer={
        upcoming ? (
          <PrimaryButton
            title={t("wontCome")}
            icon="hand-left-outline"
            variant="outline"
            onPress={() => navigation.navigate("Absence", { id: lesson.id })}
          />
        ) : null
      }
    >
      <Pill label={badge.label} tone={badge.tone} />
      <Text style={styles.title}>{lesson.courseName}</Text>
      {lesson.topic ? <Text style={styles.topic}>{lesson.topic}</Text> : null}

      <Card>
        <ListRow
          icon="calendar-outline"
          title={formatLongDate(lesson.startsAt, language)}
          subtitle={`${formatClock(lesson.startsAt)}–${formatClock(lesson.endsAt)}`}
          right={null}
        />
        <ListRow
          icon={lesson.online ? "videocam-outline" : "location-outline"}
          tone="teal"
          title={lesson.online ? t("onlineLesson") : lesson.roomName ? t("roomShort", { name: lesson.roomName }) : t("roomUnknown")}
          subtitle={lesson.groupName}
          right={null}
        />
        <ListRow
          icon="person-outline"
          tone="amber"
          title={lesson.teacherName || t("teacherUnknown")}
          subtitle={t("teacher")}
          right={null}
          last
        />
      </Card>

      {lesson.attendance ? (
        <Card>
          <Text style={styles.cardTitle}>{t("attendance")}</Text>
          <Text style={styles.body}>{t(`att_${lesson.attendance}`)}</Text>
        </Card>
      ) : null}

      {tel || tg ? (
        <View style={styles.actions}>
          {tel ? (
            <View style={styles.flex}>
              <PrimaryButton title={t("call")} icon="call-outline" variant="outline" onPress={() => openLink(tel)} />
            </View>
          ) : null}
          {tg ? (
            <View style={styles.flex}>
              <PrimaryButton title="Telegram" icon="paper-plane-outline" variant="outline" onPress={() => openLink(tg, tg.replace("tg://resolve?phone=", "https://t.me/+"))} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1 },
  title: { ...type.h1, color: c.textPrimary },
  topic: { ...type.body, color: c.textSecondary, marginTop: -space[2] },
  cardTitle: { ...type.h3, color: c.textPrimary, marginBottom: space[1] },
  body: { ...type.body, color: c.textSecondary },
  actions: { flexDirection: "row", gap: space[3] },
});
