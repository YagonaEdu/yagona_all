// Asks "are you sure?" before a step that cannot be undone, such as a delete.
// The web build has no native alert with buttons, so it uses window.confirm.
import { Alert, Platform } from "react-native";

export function confirmAction({ title, message, ok, cancel, destructive = true }) {
  if (Platform.OS === "web") {
    // eslint-disable-next-line no-alert
    return Promise.resolve(typeof window !== "undefined" && window.confirm([title, message].filter(Boolean).join("\n\n")));
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancel, style: "cancel", onPress: () => resolve(false) },
      { text: ok, style: destructive ? "destructive" : "default", onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}
