// Teacher tabs from the Figma teacher page: Сегодня, Группы, a teal «+»
// in the middle (6.1 «Создать»), Проверка, Аналитика.
import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet, IconTile } from "../components/ui";
import { PressableScale } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { makeTabStyles, TabIcon } from "../navigation/MainTabs";
import { radius, space, type, useStyles, useTheme } from "../theme";
import TeacherAnalyticsScreen from "./screens/TeacherAnalyticsScreen";
import TeacherGroupsScreen from "./screens/TeacherGroupsScreen";
import TeacherHomeScreen from "./screens/TeacherHomeScreen";
import TeacherReviewScreen from "./screens/TeacherReviewScreen";
import { useTeacher } from "./TeacherProvider";
import { BrandFab } from "./BrandButton";

const Tab = createBottomTabNavigator();

const TABS = {
  Today: { icon: "home-outline", active: "home", label: "t_tabToday" },
  Groups: { icon: "people-outline", active: "people", label: "t_tabGroups" },
  Create: null,
  Review: { icon: "checkbox-outline", active: "checkbox", label: "t_tabReview" },
  Analytics: { icon: "stats-chart-outline", active: "stats-chart", label: "t_tabAnalytics" },
};

function Empty() {
  return null;
}

function TeacherTabBar({ state, navigation }) {
  const styles = useStyles(makeTabStyles);
  const own = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { view } = useTeacher();
  const [menu, setMenu] = useState(false);
  const pending = view?.queue.length || 0;

  const open = (route) => {
    setMenu(false);
    navigation.navigate(route);
  };

  return (
    <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom - 6, 10) }]}>
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const tab = TABS[route.name];
          if (!tab) {
            return (
              <View key={route.key} style={styles.item}>
                <BrandFab onPress={() => setMenu(true)} accessibilityLabel={t("t_create")} />
              </View>
            );
          }
          const focused = state.index === index;
          const color = focused ? colors.blue : colors.textSecondary;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={t(tab.label)}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
              }}
              style={styles.item}
            >
              <View>
                <TabIcon focused={focused} name={focused ? tab.active : tab.icon} color={color} />
                {route.name === "Review" && pending ? (
                  <View style={own.badge}>
                    <Text style={own.badgeText}>{pending > 99 ? "99+" : pending}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.label, { color }, focused && styles.labelOn]} numberOfLines={1}>
                {t(tab.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <BottomSheet visible={menu} onClose={() => setMenu(false)} title={t("t_create")}>
        <View style={own.grid}>
          <CreateTile icon="checkbox-outline" tone="blue" title={t("t_task")} sub={t("t_taskSub")} onPress={() => open("NewHomework")} />
          <CreateTile icon="mail-outline" tone="blue" title={t("t_announcement")} sub={t("t_announcementSub")} onPress={() => open("Announcement")} />
          <CreateTile icon="school-outline" tone="teal" title={t("t_exam")} sub={t("t_examSub")} onPress={() => open("NewExam")} />
        </View>
      </BottomSheet>
    </View>
  );
}

function CreateTile({ icon, tone, title, sub, onPress }) {
  const own = useStyles(makeStyles);
  return (
    <PressableScale onPress={onPress} style={own.tile} accessibilityRole="button" accessibilityLabel={title}>
      <IconTile icon={icon} tone={tone} size={40} />
      <Text style={own.tileTitle}>{title}</Text>
      <Text style={own.tileSub}>{sub}</Text>
    </PressableScale>
  );
}

export default function TeacherTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, animation: "shift" }} tabBar={(props) => <TeacherTabBar {...props} />}>
      <Tab.Screen name="Today" component={TeacherHomeScreen} />
      <Tab.Screen name="Groups" component={TeacherGroupsScreen} />
      <Tab.Screen name="Create" component={Empty} />
      <Tab.Screen name="Review" component={TeacherReviewScreen} />
      <Tab.Screen name="Analytics" component={TeacherAnalyticsScreen} />
    </Tab.Navigator>
  );
}

const makeStyles = (c) => ({
  plus: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -2,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: c.amber,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.surface,
  },
  badgeText: { fontSize: 10, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  grid: { flexDirection: "row", gap: space[3], paddingHorizontal: space[5], paddingBottom: space[5] },
  tile: { flex: 1, gap: space[2], padding: space[4], borderRadius: radius.xl, backgroundColor: c.background },
  tileTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  tileSub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
