import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LanguageProvider, useLanguage } from "./src/i18n/LanguageContext";
import { ToastProvider } from "./src/components/Toast";
import RootNavigator from "./src/navigation/RootNavigator";
import IntroScreen from "./src/screens/IntroScreen";
import LanguageScreen from "./src/screens/LanguageScreen";
import OnboardingScreen from "./src/screens/OnboardingScreen";
import { logout, onSessionExpired } from "./src/api";
import { loadSession } from "./src/session";
import { ThemeProvider, useTheme } from "./src/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

const ONBOARDING_KEY = "yagona.onboardingSeen.v1";

function AppShell() {
  const { colors, scheme } = useTheme();
  const { ready: languageReady, hasLanguage, setLanguage } = useLanguage();
  const [session, setSession] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  // null = still reading storage; true/false once known.
  const [onboardingSeen, setOnboardingSeen] = useState(null);
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY)
      .then((value) => setOnboardingSeen(value === "1"))
      .catch(() => setOnboardingSeen(true));
  }, []);

  const finishOnboarding = useCallback(() => {
    setOnboardingSeen(true);
    AsyncStorage.setItem(ONBOARDING_KEY, "1").catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await loadSession();
      if (!cancelled) {
        setSession(stored);
        setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The login expired for good (or the account was blocked): back to login.
  useEffect(() => onSessionExpired(() => setSession(null)), []);

  const finishIntro = useCallback(() => setIntroDone(true), []);
  const bootReady = (fontsLoaded || fontError) && sessionReady && languageReady && onboardingSeen !== null;

  const onLayout = useCallback(async () => {
    if (bootReady) {
      await SplashScreen.hideAsync();
    }
  }, [bootReady]);

  if (!bootReady) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} onLayout={onLayout}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      {!introDone ? (
        <IntroScreen onDone={finishIntro} />
      ) : !hasLanguage ? (
        <LanguageScreen onSelect={setLanguage} />
      ) : !session && !onboardingSeen ? (
        <OnboardingScreen onDone={finishOnboarding} />
      ) : (
        <RootNavigator
          session={session}
          onLoggedIn={async () => setSession(await loadSession())}
          onLogout={async () => {
            await logout();
            setSession(null);
          }}
        />
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <LanguageProvider>
          <ToastProvider>
            <AppShell />
          </ToastProvider>
        </LanguageProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
