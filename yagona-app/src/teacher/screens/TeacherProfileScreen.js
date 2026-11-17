// 8.1 «Профиль» (Figma): navy hero with the teacher's numbers, then
// library, center, settings, security and log out.
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { switchTenant } from "../../api";
import { Avatar, BottomSheet, Card, ListRow } from "../../components/ui";
import { centerColor } from "../../components/CentersSheet";
import { initials } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { useSession } from "../../navigation/session";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

export default function TeacherProfileScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { onLogout, onSessionChange } = useSession();
  const { view, center, memberships } = useTeacher();
  const [centersOpen, setCentersOpen] = useState(false);
  const [switching, setSwitching] = useState(null);
  const name = view?.me?.name || "";
  const courses = [...new Set((view?.groups || []).map((g) => view.courseName(g.course)).filter(Boolean))];
  const weekLessons = (view?.lessons || []).filter((l) => l.startsAt >= new Date()).length;
  const others = memberships.length - 1;

  const pick = async (item) => {
    if (item.tenant_id === center?.tenant_id) {
      setCentersOpen(false);
      return;
    }
    setSwitching(item.tenant_id);
    try {
      await switchTenant(item.tenant_id);
      setCentersOpen(false);
      await onSessionChange?.();
    } finally {
      setSwitching(null);
    }
  };

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <SafeAreaView edges={["top"]} style={styles.heroInner}>
            <View style={styles.topRow}>
              <Pressable hitSlop={6} onPress={() => navigation.goBack()} style={styles.round} accessibilityRole="button" accessibilityLabel={t("back")}>
                <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
              </Pressable>
              <Pressable hitSlop={6} onPress={() => navigation.navigate("Settings")} style={styles.round} accessibilityRole="button" accessibilityLabel={t("settings")}>
                <Ionicons name="settings-outline" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
            <Pressable onPress={() => navigation.navigate("ProfileEdit")} accessibilityRole="button" accessibilityLabel={t("t_editProfile")}>
              <Avatar name={name} size={76} uri={view?.me?.photo_url} avatar={view?.me?.avatar} />
              <View style={styles.camera}>
                <Ionicons name="camera" size={13} color="#FFFFFF" />
              </View>
            </Pressable>
            <Text style={styles.name}>{name}</Text>
            <Text style={styles.meta} numberOfLines={2}>
              {[courses.join(", "), center?.tenant_name].filter(Boolean).join(" · ") || t("t_roleTeacher")}
            </Text>
            <View style={styles.stats}>
              <Stat value={view?.groups.length ?? "—"} label={t("t_groupsLabel")} />
              <Stat value={view?.dashboard?.students_count ?? "—"} label={t("t_studentsLabel")} />
              <Stat value={view ? weekLessons : "—"} label={t("t_lessonsAhead")} />
            </View>
          </SafeAreaView>
        </View>

        <View style={styles.body}>
          <Card>
            <ListRow icon="person-circle-outline" tone="blue" title={t("t_editProfile")} subtitle={t("t_editProfileSub")} onPress={() => navigation.navigate("ProfileEdit")} />
            <ListRow icon="layers-outline" tone="blue" title={t("t_library")} subtitle={t("t_librarySub")} onPress={() => navigation.navigate("Library")} />
            <ListRow
              icon="home-outline"
              tone="blue"
              title={t("t_centerTitle")}
              subtitle={[center?.tenant_name, others > 0 ? t("t_moreCenters", { count: others }) : null].filter(Boolean).join(" · ")}
              onPress={memberships.length > 1 ? () => setCentersOpen(true) : undefined}
              last
            />
          </Card>
          <Card>
            <ListRow icon="settings-outline" tone="blue" title={t("settings")} subtitle={t("settingsSub")} onPress={() => navigation.navigate("Settings")} />
            <ListRow icon="lock-closed-outline" tone="blue" title={t("t_security")} subtitle={t("changePassword")} onPress={() => navigation.navigate("ChangePassword")} last />
          </Card>
          <Card>
            <Pressable onPress={onLogout} accessibilityRole="button">
              <ListRow icon="chevron-back" title={t("t_logoutAccount")} danger right={null} last />
            </Pressable>
          </Card>
        </View>
      </ScrollView>

      <BottomSheet visible={centersOpen} onClose={() => setCentersOpen(false)} title={t("myCenters")}>
        <View style={styles.sheet}>
          {memberships.map((item, index) => {
            const active = item.tenant_id === center?.tenant_id;
            return (
              <Pressable key={item.tenant_id} onPress={() => pick(item)} disabled={Boolean(switching)} style={[styles.center, active && styles.centerOn]}>
                <View style={[styles.logo, { backgroundColor: centerColor(colors, index) }]}>
                  <Text style={styles.logoText}>{initials(item.tenant_name)}</Text>
                </View>
                <View style={styles.flex}>
                  <Text style={styles.centerName} numberOfLines={1}>
                    {item.tenant_name}
                  </Text>
                  <Text style={styles.centerRole}>{t(`t_role_${item.role}`)}</Text>
                </View>
                {switching === item.tenant_id ? (
                  <ActivityIndicator color={colors.blue} />
                ) : active ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.teal} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </BottomSheet>
    </View>
  );
}

function Stat({ value, label }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  camera: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.navy,
  },
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  scroll: { paddingBottom: space[12] },
  hero: { backgroundColor: c.navy, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: "hidden" },
  heroInner: { alignItems: "center", paddingHorizontal: space[5], paddingBottom: space[5], gap: space[2] },
  topRow: { alignSelf: "stretch", flexDirection: "row", justifyContent: "space-between", paddingTop: space[3] },
  round: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  name: { ...type.h2, fontSize: 22, color: "#FFFFFF", textAlign: "center" },
  meta: { ...type.caption, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.75)", textAlign: "center" },
  stats: { flexDirection: "row", gap: space[2], marginTop: space[2] },
  stat: { alignItems: "center", paddingHorizontal: space[4], paddingVertical: space[2], borderRadius: radius.m, backgroundColor: "rgba(255,255,255,0.12)" },
  statValue: { ...type.h3, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  statLabel: { fontSize: 11, fontFamily: "Inter_500Medium", color: "rgba(255,255,255,0.75)" },
  body: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[4], gap: space[3] },
  sheet: { paddingHorizontal: space[5], paddingBottom: space[5], gap: space[2] },
  center: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.l, borderWidth: 1, borderColor: c.border },
  centerOn: { borderColor: c.teal, backgroundColor: c.softTeal },
  logo: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  logoText: { color: "#FFFFFF", fontFamily: "Inter_700Bold" },
  centerName: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  centerRole: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
