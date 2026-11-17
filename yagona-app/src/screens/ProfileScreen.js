import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import CentersSheet, { centerColor } from "../components/CentersSheet";
import { Avatar, Card, IconButton, ListRow, Pill, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatMoney, initials } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { useSession } from "../navigation/session";
import { radius, space, type, useStyles, useTheme } from "../theme";

export default function ProfileScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { onLogout } = useSession();
  const { view, sources, memberships, currentCenter } = useStudentHome();
  const { courses } = useStudy();
  const [centersOpen, setCentersOpen] = useState(false);
  const student = sources?.student;
  const user = sources?.user;
  const name = student?.full_name || user?.name || view?.avatarName || t("studentFallback");
  const phone = student?.phone || user?.phone || "";
  const payment = view?.payment;

  return (
    <Screen
      title={t("profile")}
      right={<IconButton icon="settings-outline" label={t("settings")} onPress={() => navigation.navigate("Settings")} />}
    >
      <View style={styles.hero}>
        <View style={styles.heroRow}>
          <Avatar name={name} size={72} />
          <View style={styles.flex}>
            <Text style={styles.heroName} numberOfLines={2}>
              {name}
            </Text>
            <Text style={styles.heroMeta}>{[phone, t("roleStudent")].filter(Boolean).join(" · ")}</Text>
            {currentCenter?.tenant_name ? <Text style={styles.heroMeta}>{currentCenter.tenant_name}</Text> : null}
          </View>
        </View>
        {courses.length ? (
          <View style={styles.groups}>
            {courses.slice(0, 3).map((course, i) => (
              <View key={course.id} style={styles.groupChip}>
                <View style={[styles.groupDot, { backgroundColor: colors.blue }]} />
                <Text style={styles.groupText} numberOfLines={1}>
                  {[course.groupName, course.name].filter(Boolean).join(" · ")}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      <Card onPress={() => setCentersOpen(true)} style={styles.centers} accessibilityLabel={t("myCenters")}>
        <View style={styles.logos}>
          {memberships.slice(0, 3).map((item, i) => (
            <View
              key={item.tenant_id}
              style={[styles.logo, { backgroundColor: centerColor(colors, i), marginLeft: i ? -10 : 0 }]}
            >
              <Text style={styles.logoText}>{initials(item.tenant_name)[0]}</Text>
            </View>
          ))}
        </View>
        <View style={styles.flex}>
          <Text style={styles.centersTitle}>{t("myCentersCount", { count: memberships.length })}</Text>
          <Text style={styles.centersSub} numberOfLines={2}>
            {memberships.map((item) => item.tenant_name).join(", ")}
          </Text>
        </View>
        <Text style={styles.switch}>{t("switch")}</Text>
      </Card>

      <Card>
        <ListRow
          icon="wallet-outline"
          title={t("payment")}
          subtitle={t("paymentSub")}
          right={
            payment && !payment.error ? (
              <Pill
                label={payment.overdue ? t("debt", { amount: formatMoney(payment.total, payment.currency, language) }) : t("toPayChip")}
                tone={payment.overdue ? "red" : "amber"}
              />
            ) : undefined
          }
          onPress={() => navigation.navigate("Payment")}
        />
        <ListRow
          icon="star-outline"
          title={t("progress")}
          onPress={() => navigation.navigate("Progress")}
        />
        <ListRow
          icon="people-outline"
          title={t("parents")}
          subtitle={t("parentsSub")}
          onPress={() => navigation.navigate("Parents")}
        />
        <ListRow
          icon="person-outline"
          title={t("personalData")}
          subtitle={t("personalDataSub")}
          onPress={() => navigation.navigate("Personal")}
        />
        <ListRow icon="lock-closed-outline" title={t("changePassword")} onPress={() => navigation.navigate("ChangePassword")} />
        <ListRow
          icon="settings-outline"
          title={t("settings")}
          subtitle={t("settingsSub")}
          onPress={() => navigation.navigate("Settings")}
          last
        />
      </Card>

      <Card>
        <ListRow icon="chatbubble-ellipses-outline" title={t("support")} onPress={() => navigation.navigate("Support")} />
        <Pressable onPress={onLogout} accessibilityRole="button">
          <ListRow icon="close" title={t("logOut")} danger right={null} last />
        </Pressable>
      </Card>

      <CentersSheet visible={centersOpen} onClose={() => setCentersOpen(false)} navigation={navigation} />
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  hero: { backgroundColor: c.brandSurface, borderRadius: radius.xxl, padding: space[5], gap: space[4], overflow: "hidden" },
  heroRow: { flexDirection: "row", alignItems: "center", gap: space[4] },
  heroName: { ...type.h2, fontSize: 22, color: "#FFFFFF" },
  heroMeta: { fontSize: 13, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.8)", marginTop: 2 },
  groups: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  groupChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#EAF1FE",
    maxWidth: "100%",
  },
  groupDot: { width: 6, height: 6, borderRadius: 3 },
  groupText: { fontSize: 12, fontFamily: "Inter_700Bold", color: "#14275E" },
  centers: { flexDirection: "row", alignItems: "center", gap: space[3] },
  logos: { flexDirection: "row" },
  logo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.surface,
  },
  logoText: { color: "#FFFFFF", fontFamily: "Inter_700Bold", fontSize: 12 },
  centersTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  centersSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  switch: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.blue },
});
