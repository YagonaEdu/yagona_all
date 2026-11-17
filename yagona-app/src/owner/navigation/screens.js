// Detail pages of the owner's cabinet, pushed over OwnerTabs.
import ChangePasswordScreen from "../../screens/ChangePasswordScreen";
import SettingsScreen from "../../screens/SettingsScreen";
import OwnerCenterScreen from "../screens/OwnerCenterScreen";
import OwnerComposeScreen from "../screens/OwnerComposeScreen";
import OwnerDayScreen from "../screens/OwnerDayScreen";
import OwnerDebtorsScreen from "../screens/OwnerDebtorsScreen";
import OwnerGroupsScreen from "../screens/OwnerGroupsScreen";
import OwnerLeadsScreen from "../screens/OwnerLeadsScreen";
import OwnerNotificationsScreen from "../screens/OwnerNotificationsScreen";
import OwnerStaffScreen from "../screens/OwnerStaffScreen";
import OwnerStudentScreen from "../screens/OwnerStudentScreen";

export const OWNER_SCREENS = {
  OwnerStudent: OwnerStudentScreen,
  OwnerDay: OwnerDayScreen,
  OwnerDebtors: OwnerDebtorsScreen,
  OwnerGroups: OwnerGroupsScreen,
  OwnerStaff: OwnerStaffScreen,
  OwnerLeads: OwnerLeadsScreen,
  OwnerNotifications: OwnerNotificationsScreen,
  OwnerCompose: OwnerComposeScreen,
  OwnerCenter: OwnerCenterScreen,
  Settings: SettingsScreen,
  ChangePassword: ChangePasswordScreen,
};

export const OWNER_SCREEN_MOTION = {
  OwnerCompose: { animation: "slide_from_bottom", gestureDirection: "vertical" },
};
