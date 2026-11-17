import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useStudentHome } from "../home/StudentHomeProvider";
import { initials } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { BottomSheet, IconTile } from "./ui";

const CENTER_COLORS = ["blue", "teal", "navy", "amber"];

export function centerColor(colors, index) {
  return colors[CENTER_COLORS[index % CENTER_COLORS.length]];
}

export default function CentersSheet({ visible, onClose, navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { memberships, tenantId, switchCenter, switching } = useStudentHome();

  const go = (route) => {
    onClose();
    navigation.navigate(route);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("myCenters")}
      subtitle={t("oneAccountCenters", { count: memberships.length })}
    >
      <ScrollView contentContainerStyle={styles.list}>
        {memberships.map((item, index) => {
          const active = item.tenant_id === tenantId;
          return (
            <Pressable
              key={item.tenant_id}
              onPress={async () => {
                if (!active) await switchCenter(item.tenant_id);
                onClose();
              }}
              disabled={switching}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={item.tenant_name}
              style={({ pressed }) => [styles.center, active && styles.centerOn, pressed && styles.pressed]}
            >
              <View style={[styles.logo, { backgroundColor: centerColor(colors, index) }]}>
                <Text style={styles.logoText}>{initials(item.tenant_name)}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.tenant_name}
                </Text>
                <Text style={styles.meta}>{active ? t("centerActive") : t("tapToSwitch")}</Text>
              </View>
              {switching && active ? (
                <ActivityIndicator color={colors.blue} />
              ) : active ? (
                <View style={styles.check}>
                  <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                </View>
              ) : null}
            </Pressable>
          );
        })}

        {memberships.length > 1 ? (
          <Pressable
            onPress={() => go("CombinedSchedule")}
            accessibilityRole="button"
            style={({ pressed }) => [styles.center, pressed && styles.pressed]}
          >
            <IconTile icon="calendar-outline" tone="teal" />
            <View style={styles.flex}>
              <Text style={styles.name}>{t("combinedSchedule")}</Text>
              <Text style={styles.meta}>{t("combinedScheduleHint")}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => go("AddCenter")}
          accessibilityRole="button"
          style={({ pressed }) => [styles.center, pressed && styles.pressed]}
        >
          <IconTile icon="add" tone="gray" />
          <Text style={[styles.name, styles.flex]}>{t("addCenter")}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>

        <Text style={styles.note}>{t("centersNote")}</Text>
      </ScrollView>
    </BottomSheet>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  list: { gap: space[3], paddingBottom: space[3] },
  center: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.xl,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  centerOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  pressed: { opacity: 0.75 },
  logo: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  logoText: { color: c.onPrimary, fontFamily: "Inter_700Bold", fontSize: 17 },
  name: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  meta: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary, marginTop: 2 },
  check: { width: 26, height: 26, borderRadius: 13, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" },
  note: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary, textAlign: "center", marginTop: space[2] },
});
