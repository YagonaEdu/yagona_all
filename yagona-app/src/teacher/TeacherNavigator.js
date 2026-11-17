// Stack for the teacher cabinet: tabs plus the detail screens.
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Platform } from "react-native";
import ChangePasswordScreen from "../screens/ChangePasswordScreen";
import SettingsScreen from "../screens/SettingsScreen";
import AnnouncementScreen from "./screens/AnnouncementScreen";
import AttendanceStatsScreen from "./screens/AttendanceStatsScreen";
import BatchGradeScreen from "./screens/BatchGradeScreen";
import ExamAttemptScreen from "./screens/ExamAttemptScreen";
import ExamResultsScreen from "./screens/ExamResultsScreen";
import ExamsScreen from "./screens/ExamsScreen";
import GroupPerformanceScreen from "./screens/GroupPerformanceScreen";
import LessonStartScreen from "./screens/LessonStartScreen";
import LessonSummaryScreen from "./screens/LessonSummaryScreen";
import StudentCardScreen from "./screens/StudentCardScreen";
import StudentsProgressScreen from "./screens/StudentsProgressScreen";
import SwipeGradeScreen from "./screens/SwipeGradeScreen";
import TeacherAttentionScreen from "./screens/TeacherAttentionScreen";
import TeacherWeekScreen from "./screens/TeacherWeekScreen";
import GradeScreen from "./screens/GradeScreen";
import LibraryScreen from "./screens/LibraryScreen";
import NewExamScreen from "./screens/NewExamScreen";
import NewHomeworkScreen from "./screens/NewHomeworkScreen";
import ParentReportScreen from "./screens/ParentReportScreen";
import TopicHeatmapScreen from "./screens/TopicHeatmapScreen";
import TeacherGroupScreen from "./screens/TeacherGroupScreen";
import TeacherHomeworkScreen from "./screens/TeacherHomeworkScreen";
import TeacherLessonScreen from "./screens/TeacherLessonScreen";
import TeacherProfileScreen from "./screens/TeacherProfileScreen";
import MaterialEditScreen from "./screens/MaterialEditScreen";
import MaterialScreen from "./screens/MaterialScreen";
import ProfileEditScreen from "./screens/ProfileEditScreen";
import VocabImportScreen from "./screens/VocabImportScreen";
import VocabListEditScreen from "./screens/VocabListEditScreen";
import VocabListScreen from "./screens/VocabListScreen";
import VocabListsScreen from "./screens/VocabListsScreen";
import VocabWordEditScreen from "./screens/VocabWordEditScreen";
import { TeacherProvider } from "./TeacherProvider";
import TeacherTabs from "./TeacherTabs";

const Stack = createNativeStackNavigator();

const STACK_OPTIONS = {
  headerShown: false,
  animation: Platform.OS === "android" ? "ios_from_right" : "slide_from_right",
  animationDuration: 320,
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
};

const SHEET = { animation: "slide_from_bottom", gestureDirection: "vertical" };

export default function TeacherNavigator() {
  return (
    <TeacherProvider>
      <Stack.Navigator screenOptions={STACK_OPTIONS}>
        <Stack.Screen name="TeacherMain" component={TeacherTabs} />
        <Stack.Screen name="TeacherLesson" component={TeacherLessonScreen} options={SHEET} />
        <Stack.Screen name="LessonStart" component={LessonStartScreen} options={SHEET} />
        <Stack.Screen name="LessonSummary" component={LessonSummaryScreen} options={{ animation: "fade" }} />
        <Stack.Screen name="TeacherAttention" component={TeacherAttentionScreen} />
        <Stack.Screen name="TeacherWeek" component={TeacherWeekScreen} />
        <Stack.Screen name="StudentCard" component={StudentCardScreen} />
        <Stack.Screen name="BatchGrade" component={BatchGradeScreen} />
        <Stack.Screen name="SwipeGrade" component={SwipeGradeScreen} options={SHEET} />
        <Stack.Screen name="AttendanceStats" component={AttendanceStatsScreen} />
        <Stack.Screen name="GroupPerformance" component={GroupPerformanceScreen} />
        <Stack.Screen name="StudentsProgress" component={StudentsProgressScreen} />
        <Stack.Screen name="TeacherGroup" component={TeacherGroupScreen} />
        <Stack.Screen name="TeacherHomework" component={TeacherHomeworkScreen} />
        <Stack.Screen name="Grade" component={GradeScreen} />
        <Stack.Screen name="NewHomework" component={NewHomeworkScreen} options={SHEET} />
        <Stack.Screen name="NewExam" component={NewExamScreen} options={SHEET} />
        <Stack.Screen name="Exams" component={ExamsScreen} />
        <Stack.Screen name="ExamResults" component={ExamResultsScreen} />
        <Stack.Screen name="ExamAttempt" component={ExamAttemptScreen} />
        <Stack.Screen name="TopicHeatmap" component={TopicHeatmapScreen} />
        <Stack.Screen name="ParentReport" component={ParentReportScreen} />
        <Stack.Screen name="VocabLists" component={VocabListsScreen} />
        <Stack.Screen name="VocabList" component={VocabListScreen} />
        <Stack.Screen name="VocabListEdit" component={VocabListEditScreen} options={SHEET} />
        <Stack.Screen name="VocabWordEdit" component={VocabWordEditScreen} options={SHEET} />
        <Stack.Screen name="VocabImport" component={VocabImportScreen} options={SHEET} />
        <Stack.Screen name="Material" component={MaterialScreen} />
        <Stack.Screen name="MaterialEdit" component={MaterialEditScreen} options={SHEET} />
        <Stack.Screen name="ProfileEdit" component={ProfileEditScreen} options={SHEET} />
        <Stack.Screen name="Announcement" component={AnnouncementScreen} options={SHEET} />
        <Stack.Screen name="TeacherProfile" component={TeacherProfileScreen} />
        <Stack.Screen name="Library" component={LibraryScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
      </Stack.Navigator>
    </TeacherProvider>
  );
}
