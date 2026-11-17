import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useEffect, useRef } from "react";
import { Animated, Pressable, Text, View } from "react-native";
import { motionOff } from "../components/motion";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../i18n/LanguageContext";
import HomeScreen from "../screens/HomeScreen";
import ProfileScreen from "../screens/ProfileScreen";
import ProgressScreen from "../screens/ProgressScreen";
import PracticeScreen from "../screens/PracticeScreen";
import StudyScreen from "../screens/StudyScreen";
import TutorScreen from "../screens/TutorScreen";
import { gradients } from "../gradients";
import { useStyles, useTheme } from "../theme";
import { MAX_TABBAR } from "../layout";

const Tab = createBottomTabNavigator();

const StyleSheetFill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };

const TABS = {
  Home: { icon: "home-outline", active: "home", label: "home" },
  Study: { icon: "book-outline", active: "book", label: "study" },
  // AI Ustoz sits in the middle as a raised round button: the most visible spot.
  Tutor: { icon: "sparkles", active: "sparkles", label: "tutorTab", special: true },
  Practice: { icon: "flash-outline", active: "flash", label: "dz_practice" },
  Progress: { icon: "star-outline", active: "star", label: "progress" },
  Profile: { icon: "person-outline", active: "person", label: "profile" },
};

// The active tab's pill grows in and its icon gives a small bounce.
export function TabIcon({ focused, name, color }) {
  const styles = useStyles(makeTabStyles);
  const progress = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    const toValue = focused ? 1 : 0;
    if (motionOff()) {
      progress.setValue(toValue);
      return;
    }
    Animated.spring(progress, { toValue, useNativeDriver: true, speed: 16, bounciness: 10 }).start();
  }, [focused, progress]);
  return (
    <View style={styles.iconWrap}>
      <Animated.View
        style={[
          styles.iconPill,
          {
            opacity: progress,
            transform: [{ scaleX: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
          },
        ]}
      />
      <Animated.View
        style={{ transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}
      >
        <Ionicons name={name} size={22} color={color} />
      </Animated.View>
    </View>
  );
}

// Shared by the student and owner cabinets; `tabs` maps route name → icon and label key.
export function TabBar({ state, navigation, tabs = TABS }) {
  const styles = useStyles(makeTabStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom - 6, 10) }]}>
    <View style={styles.bar} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const tab = tabs[route.name];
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
            {tab.special ? (
              <View style={[styles.special, focused && styles.specialOn]}>
                <Ionicons name={tab.icon} size={26} color="#fff" />
              </View>
            ) : (
              <TabIcon focused={focused} name={focused ? tab.active : tab.icon} color={color} />
            )}
            <Text
              style={[styles.label, { color: tab.special ? colors.violet : color }, (focused || tab.special) && styles.labelOn]}
              numberOfLines={1}
            >
              {t(tab.label)}
            </Text>
          </Pressable>
        );
      })}
    </View>
    </View>
  );
}

export default function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ headerShown: false, animation: "shift" }} tabBar={(props) => <TabBar {...props} />}>
      <Tab.Screen name="Home" component={HomeScreen} />
      {/* Schedule lives on Home (next lesson + week strip) and opens as a
          page; its tab slot goes to Practice: words, quizzes and exams. */}
      <Tab.Screen name="Study" component={StudyScreen} />
      <Tab.Screen name="Tutor" component={TutorScreen} />
      <Tab.Screen name="Practice" component={PracticeScreen} />
      <Tab.Screen name="Progress" component={ProgressScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export const makeTabStyles = (c) => ({
  // Floating rounded dock: the bar hovers above the screen background.
  dock: { backgroundColor: c.background, paddingHorizontal: 12, paddingTop: 6 },
  bar: {
    // Phones: full width; tablets: a centred dock, not a stretched strip.
    width: "100%",
    maxWidth: MAX_TABBAR,
    alignSelf: "center",
    flexDirection: "row",
    backgroundColor: c.surface,
    borderRadius: 26,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderWidth: c.scheme === "dark" ? 1 : 0,
    borderColor: c.border,
    boxShadow: c.scheme === "dark" ? "0px 8px 24px -6px rgba(0,0,0,0.6)" : "0px 10px 30px -8px rgba(20,39,94,0.28)",
  },
  item: { flex: 1, alignItems: "center", gap: 3, minHeight: 50 },
  iconWrap: {
    width: 44,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPill: { ...StyleSheetFill, borderRadius: 12, backgroundColor: c.softBlue },
  // Raised gradient circle for AI Ustoz.
  special: {
    width: 54,
    height: 54,
    marginTop: -24,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.violet,
    backgroundImage: gradients.hero,
    borderWidth: 4,
    borderColor: c.surface,
    boxShadow: "0px 8px 18px -4px rgba(115,87,217,0.55)",
  },
  specialOn: { transform: [{ scale: 1.06 }] },
  label: { fontSize: 11, lineHeight: 14, fontFamily: "Inter_500Medium" },
  labelOn: { fontFamily: "Inter_700Bold" },
});
