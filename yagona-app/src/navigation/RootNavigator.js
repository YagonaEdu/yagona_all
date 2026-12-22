import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { api, cabinetFor } from "../api";
import LevelUp from "../components/LevelUp";
import { StudyProvider } from "../data/StudyProvider";
import { StudentHomeProvider } from "../home/StudentHomeProvider";
import AbsenceScreen from "../screens/AbsenceScreen";
import AddCenterScreen from "../screens/AddCenterScreen";
import AssignmentScreen from "../screens/AssignmentScreen";
import ChangePasswordScreen from "../screens/ChangePasswordScreen";
import ScheduleScreen from "../screens/ScheduleScreen";
import VocabScreen from "../screens/VocabScreen";
import CombinedScheduleScreen from "../screens/CombinedScheduleScreen";
import CourseScreen from "../screens/CourseScreen";
import ExamScreen from "../screens/ExamScreen";
import SelfTestsScreen from "../screens/SelfTestsScreen";
import SelfTestRunScreen from "../screens/SelfTestRunScreen";
import GradeScreen from "../screens/GradeScreen";
import InvoiceScreen from "../screens/InvoiceScreen";
import LessonScreen from "../screens/LessonScreen";
import LoginScreen from "../screens/LoginScreen";
import MaterialScreen from "../screens/MaterialScreen";
import MissionDoneScreen from "../screens/MissionDoneScreen";
import MissionQuizScreen from "../screens/MissionQuizScreen";
import NotificationsScreen from "../screens/NotificationsScreen";
import ParentsScreen from "../screens/ParentsScreen";
import PaymentScreen from "../screens/PaymentScreen";
import PersonalScreen from "../screens/PersonalScreen";
import ProgressScreen from "../screens/ProgressScreen";
import RewardsScreen from "../screens/RewardsScreen";
import SettingsScreen from "../screens/SettingsScreen";
import SupportScreen from "../screens/SupportScreen";
import SubmitScreen from "../screens/SubmitScreen";
import { useTheme } from "../theme";
import { SessionContext } from "./session";
import MainTabs from "./MainTabs";
import TeacherNavigator from "../teacher/TeacherNavigator";
import OwnerNavigator from "../owner/navigation/OwnerNavigator";

const Stack = createNativeStackNavigator();

// Page transitions: regular pages slide in from the right (iOS-style on both
// platforms, with swipe-back), focused tasks rise from the bottom and the
// celebration screen fades in.
const STACK_OPTIONS = {
  headerShown: false,
  animation: Platform.OS === "android" ? "ios_from_right" : "slide_from_right",
  animationDuration: 320,
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
};

const SHEET_MOTION = { animation: "slide_from_bottom", gestureDirection: "vertical" };

const SCREEN_MOTION = {
  MissionQuiz: SHEET_MOTION,
  Submit: SHEET_MOTION,
  Absence: SHEET_MOTION,
  MissionDone: { animation: "fade", gestureEnabled: false },
};

const DETAIL_SCREENS = {
  Notifications: NotificationsScreen,
  Lesson: LessonScreen,
  Absence: AbsenceScreen,
  Course: CourseScreen,
  Assignment: AssignmentScreen,
  Submit: SubmitScreen,
  MissionQuiz: MissionQuizScreen,
  MissionDone: MissionDoneScreen,
  Rewards: RewardsScreen,
  Exam: ExamScreen,
  SelfTests: SelfTestsScreen,
  SelfTestRun: SelfTestRunScreen,
  Material: MaterialScreen,
  Grade: GradeScreen,
  Payment: PaymentScreen,
  Invoice: InvoiceScreen,
  Personal: PersonalScreen,
  ChangePassword: ChangePasswordScreen,
  Settings: SettingsScreen,
  Parents: ParentsScreen,
  Support: SupportScreen,
  AddCenter: AddCenterScreen,
  CombinedSchedule: CombinedScheduleScreen,
  Schedule: ScheduleScreen,
  Vocab: VocabScreen,
  // Grades and achievements: opened from Home and Profile (no longer a bottom tab).
  Progress: ProgressScreen,
};

// The server marks accounts with a temporary password; they must set their own first.
function useMustChangePassword(session, onLoggedIn) {
  const [forced, setForced] = useState(false);
  const signedIn = Boolean(session?.access);
  const demo = Boolean(session?.demo);
  const flagged = Boolean(session?.user?.must_change_password);

  useEffect(() => {
    if (!signedIn || demo) {
      setForced(false);
      return undefined;
    }
    setForced(flagged);
    let cancelled = false;
    api
      .get("/me", { tenant: false })
      .then((me) => {
        if (!cancelled) setForced(Boolean(me?.must_change_password));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [signedIn, demo, flagged]);

  const done = useCallback(async () => {
    try {
      const me = await api.get("/me", { tenant: false });
      setForced(Boolean(me?.must_change_password));
    } catch {
      setForced(false);
    }
    await onLoggedIn();
  }, [onLoggedIn]);

  return [forced, done];
}

export default function RootNavigator({ session, onLoggedIn, onLogout }) {
  const { colors, scheme } = useTheme();
  const [mustChange, passwordDone] = useMustChangePassword(session, onLoggedIn);
  // The role in the current center decides which cabinet opens.
  const cabinet = cabinetFor(session);
  const sessionValue = { session, onLogout, onSessionChange: onLoggedIn, reloadSession: onLoggedIn };
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.background,
      text: colors.textPrimary,
      border: colors.border,
      primary: colors.blue,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      {session && mustChange ? (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="ForcedPassword">
            {(props) => <ChangePasswordScreen {...props} forced onDone={passwordDone} />}
          </Stack.Screen>
        </Stack.Navigator>
      ) : cabinet === "owner" ? (
        // Key by center: switching to another center reloads the whole cabinet.
        <SessionContext.Provider value={sessionValue}>
          <OwnerNavigator key={session.tenantId} />
        </SessionContext.Provider>
      ) : cabinet === "teacher" ? (
        <SessionContext.Provider value={sessionValue}>
          <TeacherNavigator key={session.tenantId} />
        </SessionContext.Provider>
      ) : session ? (
        <SessionContext.Provider value={sessionValue}>
          <StudentHomeProvider>
            <StudyProvider>
              <Stack.Navigator screenOptions={STACK_OPTIONS}>
                <Stack.Screen name="Main" component={MainTabs} />
                {Object.entries(DETAIL_SCREENS).map(([name, component]) => (
                  <Stack.Screen key={name} name={name} component={component} options={SCREEN_MOTION[name]} />
                ))}
              </Stack.Navigator>
              <LevelUp />
            </StudyProvider>
          </StudentHomeProvider>
        </SessionContext.Provider>
      ) : (
        <Stack.Navigator screenOptions={{ headerShown: false, animation: "fade" }}>
          <Stack.Screen name="Login">{() => <LoginScreen onLoggedIn={onLoggedIn} />}</Stack.Screen>
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
