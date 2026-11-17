import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import OwnerDashboardScreen from "../screens/OwnerDashboardScreen";
import OwnerFinanceScreen from "../screens/OwnerFinanceScreen";
import OwnerMoreScreen from "../screens/OwnerMoreScreen";
import OwnerScheduleScreen from "../screens/OwnerScheduleScreen";
import OwnerStudentsScreen from "../screens/OwnerStudentsScreen";
import { TabBar } from "../../navigation/MainTabs";

const Tab = createBottomTabNavigator();

const TABS = {
  OwnerHome: { icon: "grid-outline", active: "grid", label: "ownTabSummary" },
  OwnerStudents: { icon: "people-outline", active: "people", label: "ownTabStudents" },
  OwnerSchedule: { icon: "calendar-clear-outline", active: "calendar-clear", label: "ownTabSchedule" },
  OwnerFinance: { icon: "wallet-outline", active: "wallet", label: "ownTabFinance" },
  OwnerMore: { icon: "menu-outline", active: "menu", label: "ownTabMore" },
};

export default function OwnerTabs() {
  return (
    <Tab.Navigator
      screenOptions={{ headerShown: false, animation: "shift" }}
      tabBar={(props) => <TabBar {...props} tabs={TABS} />}
    >
      <Tab.Screen name="OwnerHome" component={OwnerDashboardScreen} />
      <Tab.Screen name="OwnerStudents" component={OwnerStudentsScreen} />
      <Tab.Screen name="OwnerSchedule" component={OwnerScheduleScreen} />
      <Tab.Screen name="OwnerFinance" component={OwnerFinanceScreen} />
      <Tab.Screen name="OwnerMore" component={OwnerMoreScreen} />
    </Tab.Navigator>
  );
}
