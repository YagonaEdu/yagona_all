import { Pressable, Text, View } from "react-native";
import { Avatar, Card, ListRow, Screen } from "../../components/ui";
import { useLanguage } from "../../i18n/LanguageContext";
import { useSession } from "../../navigation/session";
import { useOwner } from "../OwnerProvider";
import { formatUzPhone } from "../../phone";
import { BRAND_GRADIENT, BrandPattern, CenterSwitcher, personName, roleLabel } from "../ui";
import { radius, space, type, useStyles } from "../../theme";

export default function OwnerMoreScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { onLogout } = useSession();
  const { user, membership } = useOwner();
  const name = personName(user, t("ownRoleOwner"));
  const go = (route) => () => navigation.navigate(route);

  return (
    <Screen title={t("ownTabMore")}>
      <View style={styles.hero}>
        <BrandPattern size={180} style={styles.pattern} />
        <Avatar name={name} size={64} />
        <View style={styles.flex}>
          <Text style={styles.heroName} numberOfLines={2}>
            {name}
          </Text>
          <Text style={styles.heroMeta} numberOfLines={1}>
            {[roleLabel(t, membership?.role), membership?.position].filter(Boolean).join(" · ")}
          </Text>
          {user?.phone || user?.email ? (
            <Text style={styles.heroMeta} numberOfLines={1}>
              {user.phone ? formatUzPhone(user.phone) : user.email}
            </Text>
          ) : null}
        </View>
      </View>

      <CenterSwitcher />

      <Card>
        <ListRow icon="today-outline" tone="teal" title={t("ownDayTitle")} subtitle={t("ownDaySub")} onPress={go("OwnerDay")} />
        <ListRow icon="alert-circle-outline" title={t("ownDebtors")} subtitle={t("ownDebtorsSub")} onPress={go("OwnerDebtors")} />
        <ListRow icon="layers-outline" title={t("ownGroupsCourses")} subtitle={t("ownGroupsCoursesSub")} onPress={go("OwnerGroups")} />
        <ListRow icon="id-card-outline" tone="teal" title={t("ownStaff")} subtitle={t("ownStaffSub")} onPress={go("OwnerStaff")} />
        <ListRow icon="funnel-outline" tone="teal" title={t("ownLeads")} subtitle={t("ownLeadsSub")} onPress={go("OwnerLeads")} />
        <ListRow
          icon="megaphone-outline"
          tone="blue"
          title={t("ownNotifications")}
          subtitle={t("ownNotificationsSub")}
          onPress={go("OwnerNotifications")}
        />
        <ListRow
          icon="business-outline"
          tone="blue"
          title={t("ownCenterSettings")}
          subtitle={t("ownCenterSettingsSub")}
          onPress={go("OwnerCenter")}
          last
        />
      </Card>

      <Card>
        <ListRow icon="settings-outline" title={t("settings")} subtitle={t("ownAppSettingsSub")} onPress={go("Settings")} />
        <ListRow icon="lock-closed-outline" title={t("changePassword")} onPress={go("ChangePassword")} />
        <Pressable onPress={onLogout} accessibilityRole="button" accessibilityLabel={t("logOut")}>
          <ListRow icon="log-out-outline" title={t("logOut")} danger right={null} last />
        </Pressable>
      </Card>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    backgroundColor: c.brandSurface,
    backgroundImage: BRAND_GRADIENT,
    overflow: "hidden",
    borderRadius: radius.xxl,
    padding: space[5],
  },
  pattern: { position: "absolute", right: -50, top: -40 },
  heroName: { ...type.h2, color: "#FFFFFF" },
  heroMeta: { fontSize: 13, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.8)", marginTop: 2 },
});
