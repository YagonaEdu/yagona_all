import { useState } from "react";
import { Text, View } from "react-native";
import { Card, Chips, DemoNote, EmptyState, IconTile, Screen, TextAction } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { formatClock, formatDayMonth, isSameDay } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { space, type, useStyles } from "../theme";

const CATEGORY = {
  assignment: ["document-text-outline", "blue"],
  grade: ["star-outline", "teal"],
  payment: ["wallet-outline", "red"],
  schedule: ["calendar-outline", "amber"],
  attendance: ["checkmark-circle-outline", "teal"],
  announcement: ["megaphone-outline", "blue"],
};

export default function NotificationsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { notifications, notificationsDemo, markAllRead, unread } = useStudy();
  const [filter, setFilter] = useState("all");
  const now = new Date();
  const list = notifications.filter((item) =>
    filter === "all" ? true : filter === "announcement" ? item.category === "announcement" : item.category !== "announcement",
  );

  return (
    <Screen title={t("notifications")} onBack={navigation.goBack}>
      <Chips
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: t("all"), count: unread || undefined },
          { value: "study", label: t("studyFilter") },
          { value: "announcement", label: t("announcements") },
        ]}
      />
      {notificationsDemo ? <DemoNote /> : null}
      {unread ? <TextAction title={t("markAllRead")} onPress={markAllRead} /> : null}
      {!list.length ? <EmptyState icon="notifications-off-outline" title={t("noNotifications")} /> : null}
      {list.map((item) => {
        const [icon, tone] = CATEGORY[item.category] || CATEGORY.announcement;
        const date = new Date(item.created_at);
        return (
          <Card key={item.id} style={[styles.row, !item.read && styles.unread]}>
            <IconTile icon={icon} tone={tone} />
            <View style={styles.flex}>
              <View style={styles.head}>
                <Text style={styles.title} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.time}>{isSameDay(date, now) ? formatClock(date) : formatDayMonth(date, language)}</Text>
              </View>
              <Text style={styles.message}>{item.message}</Text>
            </View>
            {!item.read ? <View style={styles.dot} /> : null}
          </Card>
        );
      })}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
  unread: { borderWidth: 1, borderColor: c.softBlue },
  head: { flexDirection: "row", gap: space[2], alignItems: "center" },
  title: { ...type.body, flex: 1, fontFamily: "Inter_700Bold", color: c.textPrimary },
  time: { fontSize: 12, fontFamily: "Inter_500Medium", color: c.textSecondary },
  message: { ...type.bodySmall, color: c.textSecondary, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: c.blue, marginTop: 6 },
});
