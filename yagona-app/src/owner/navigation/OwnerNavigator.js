// Stack for the owner's cabinet (roles owner, admin, accountant): tabs plus
// the detail screens from screens.js. Mounted by RootNavigator.
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Platform } from "react-native";
import { OwnerProvider } from "../OwnerProvider";
import OwnerTabs from "./OwnerTabs";
import { OWNER_SCREEN_MOTION, OWNER_SCREENS } from "./screens";

const Stack = createNativeStackNavigator();

const STACK_OPTIONS = {
  headerShown: false,
  animation: Platform.OS === "android" ? "ios_from_right" : "slide_from_right",
  animationDuration: 320,
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
};

export default function OwnerNavigator() {
  return (
    <OwnerProvider>
      <Stack.Navigator screenOptions={STACK_OPTIONS}>
        <Stack.Screen name="OwnerMain" component={OwnerTabs} />
        {Object.entries(OWNER_SCREENS).map(([name, component]) => (
          <Stack.Screen key={name} name={name} component={component} options={OWNER_SCREEN_MOTION[name]} />
        ))}
      </Stack.Navigator>
    </OwnerProvider>
  );
}
