// Short confirmation bubble at the bottom of the screen ("Заявка отправлена").
// Replaces system alerts for messages that need no answer.
import { Ionicons } from "@expo/vector-icons";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { motionOff } from "./motion";

const ToastContext = createContext(() => {});

// Lets code outside React (e.g. openLink) show a toast too.
let globalShow = null;
export function showToast(message, tone) {
  globalShow?.(message, tone);
}

export function useToast() {
  return useContext(ToastContext);
}

const ICONS = { success: "checkmark-circle", error: "alert-circle", info: "information-circle" };

export function ToastProvider({ children }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(null);
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef(null);

  const hide = useCallback(() => {
    Animated.timing(progress, { toValue: 0, duration: motionOff() ? 0 : 200, useNativeDriver: true }).start(
      ({ finished }) => finished && setToast(null),
    );
  }, [progress]);

  const show = useCallback(
    (message, tone = "success") => {
      if (!message) return;
      clearTimeout(timer.current);
      setToast({ message, tone, id: Date.now() });
      AccessibilityInfo.announceForAccessibility?.(message);
      if (motionOff()) progress.setValue(1);
      else Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 6 }).start();
      timer.current = setTimeout(hide, 2600);
    },
    [progress, hide],
  );

  useEffect(() => {
    globalShow = show;
    return () => {
      if (globalShow === show) globalShow = null;
      clearTimeout(timer.current);
    };
  }, [show]);

  const tint = toast?.tone === "error" ? colors.red : toast?.tone === "info" ? colors.blue : colors.teal;

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.wrap,
            { bottom: insets.bottom + 84 },
            {
              opacity: progress,
              transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
            },
          ]}
        >
          <View style={styles.toast}>
            <Ionicons name={ICONS[toast.tone] || ICONS.success} size={20} color={tint} />
            <Text style={styles.text}>{toast.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const makeStyles = (c) => ({
  wrap: { position: "absolute", left: space[5], right: space[5], alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    maxWidth: 420,
    paddingHorizontal: space[4],
    paddingVertical: space[3],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: "#0B1B3F",
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  text: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary, flexShrink: 1 },
});
