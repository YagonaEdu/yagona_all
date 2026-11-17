import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useRef } from "react";
import { Text, View } from "react-native";
import { Card, IconTile, Pill, PrimaryButton, ProgressBar, Screen } from "../../components/ui";
import { formatClock, formatDayMonth, isSameDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { listPath, useQuery } from "../useQuery";
import { QueryState } from "../ui";
import { space, type, useStyles, useTheme } from "../../theme";

const CATEGORY = {
  announcement: ["megaphone-outline", "blue"],
  payment: ["wallet-outline", "red"],
  attendance: ["checkmark-circle-outline", "teal"],
  schedule: ["calendar-outline", "teal"],
  students: ["people-outline", "blue"],
  staff: ["id-card-outline", "teal"],
  crm: ["funnel-outline", "blue"],
  system: ["information-circle-outline", "gray"],
};

const RECIPIENT_KEYS = {
  all_students: "ownToAllStudents",
  group: "ownToGroup",
  course: "ownToCourse",
  students: "ownToStudents",
  student: "ownToStudent",
};

export default function OwnerNotificationsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const sent = useQuery(listPath("/notifications/sent"), { list: true });
  const { refresh } = sent;
  const list = sent.data || [];
  const now = new Date();

  // Coming back from the compose screen: show the message just sent.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      refresh();
    }, [refresh]),
  );

  return (
    <Screen
      title={t("ownNotifications")}
      onBack={navigation.goBack}
      refreshing={sent.refreshing}
      onRefresh={refresh}
      footer={<PrimaryButton title={t("ownNewNotification")} icon="add" onPress={() => navigation.navigate("OwnerCompose")} />}
    >
      <Text style={styles.lead}>{t("ownNotificationsLead")}</Text>
      <QueryState
        query={sent}
        skeletons={3}
        height={110}
        empty={!list.length}
        emptyIcon="megaphone-outline"
        emptyTitle={t("ownNoSent")}
        emptyBody={t("ownNoSentHint")}
      >
        <View style={styles.list}>
          {list.map((item) => {
            const [icon, tone] = CATEGORY[item.category] || CATEGORY.announcement;
            const date = new Date(item.created_at);
            const total = item.recipients_count || 0;
            const read = item.read_count || 0;
            return (
              <Card key={item.id} style={styles.card}>
                <View style={styles.head}>
                  <IconTile icon={icon} tone={tone} size={40} />
                  <View style={styles.flex}>
                    <Text style={styles.title} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.meta}>
                      {[
                        isSameDay(date, now) ? formatClock(date) : formatDayMonth(date, language),
                        RECIPIENT_KEYS[item.recipient_type] ? t(RECIPIENT_KEYS[item.recipient_type]) : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                  {item.priority && item.priority !== "normal" ? (
                    <Pill label={t(item.priority === "critical" ? "ownPrioCritical" : "ownPrioImportant")} tone="red" />
                  ) : null}
                </View>
                <Text style={styles.message} numberOfLines={3}>
                  {item.message}
                </Text>
                <Text style={styles.meta}>{t("ownReadOf", { read, total })}</Text>
                <ProgressBar value={total ? read / total : 0} color={colors.teal} height={6} />
              </Card>
            );
          })}
        </View>
      </QueryState>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  lead: { ...type.bodySmall, color: c.textSecondary },
  list: { gap: space[3] },
  card: { gap: space[3] },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  title: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  meta: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary },
  message: { ...type.bodySmall, color: c.textPrimary },
});
