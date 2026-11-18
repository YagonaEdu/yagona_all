import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { StyleSheet, useColorScheme } from "react-native";

// Palette mirrors the «Тема Yagona» variable collection in Figma.
const brand = {
  navy: "#14275E",
  blue: "#2D6BEA",
  bluePressed: "#2259C9",
  teal: "#12998B",
  tealPressed: "#0E7F73",
  red: "#E5484D",
  amber: "#E8920C",
  violet: "#7357D9",
  onPrimary: "#FFFFFF",
};

export const lightColors = {
  ...brand,
  scheme: "light",
  background: "#F4F6FB",
  surface: "#FFFFFF",
  surfaceElevated: "#FFFFFF",
  brandSurface: "#14275E",
  accentSurface: "#14275E",
  textPrimary: "#14275E",
  textSecondary: "#687A9E",
  textMuted: "#9AA6BF",
  border: "#E3E8F2",
  segment: "#E8ECF5",
  track: "#E8ECF5",
  skeleton: "#E3E8F2",
  softBlue: "#EAF1FE",
  softTeal: "#E2F5F2",
  softAmber: "#FEF3E2",
  softRed: "#FDECEC",
  softGray: "#EEF1F7",
  softViolet: "#F0ECFC",
  success: "#12998B",
  warning: "#E8920C",
  error: "#E5484D",
  primary: "#2D6BEA",
  primaryPressed: "#2259C9",
  secondary: "#2D6BEA",
  accent: "#12998B",
  overlay: "rgba(11, 19, 48, 0.45)",
  shadow: "#14275E",
};

export const darkColors = {
  ...brand,
  scheme: "dark",
  background: "#0B1330",
  surface: "#152048",
  surfaceElevated: "#1B2858",
  brandSurface: "#1B2B66",
  accentSurface: "#2D6BEA",
  textPrimary: "#EEF2FF",
  textSecondary: "#A3B0D0",
  textMuted: "#6F7DA3",
  border: "#24326A",
  segment: "#1B2858",
  track: "#24326A",
  skeleton: "#1E2B5C",
  softBlue: "#1C2E6B",
  softTeal: "#123F4A",
  softAmber: "#3A2E1E",
  softRed: "#3D1F2E",
  softGray: "#1E2B5C",
  softViolet: "#2C2560",
  success: "#2BBBAA",
  warning: "#F0A23A",
  error: "#F06A6E",
  primary: "#2D6BEA",
  primaryPressed: "#2259C9",
  secondary: "#6F9BFF",
  accent: "#2BBBAA",
  overlay: "rgba(0, 0, 0, 0.6)",
  shadow: "#000000",
};

export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
};

export const radius = {
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  xxl: 24,
};

export const type = {
  display: { fontSize: 40, lineHeight: 46, fontFamily: "Inter_700Bold" },
  h1: { fontSize: 26, lineHeight: 32, fontFamily: "Inter_700Bold" },
  h2: { fontSize: 20, lineHeight: 26, fontFamily: "Inter_700Bold" },
  h3: { fontSize: 17, lineHeight: 22, fontFamily: "Inter_600SemiBold" },
  body: { fontSize: 16, lineHeight: 24, fontFamily: "Inter_400Regular" },
  bodySmall: { fontSize: 14, lineHeight: 20, fontFamily: "Inter_400Regular" },
  caption: { fontSize: 12, lineHeight: 16, fontFamily: "Inter_500Medium" },
  button: { fontSize: 16, lineHeight: 20, fontFamily: "Inter_600SemiBold" },
};

export function cardShadow(c) {
  if (c.scheme === "dark") return {};
  return {
    shadowColor: c.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  };
}

const KEY = "yagona.theme";
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const system = useColorScheme();
  // Light by default; "system" and "dark" stay available in Settings and are remembered.
  const [mode, setModeState] = useState("light");

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((stored) => {
        if (stored === "light" || stored === "dark" || stored === "system") setModeState(stored);
      })
      .catch(() => {});
  }, []);

  const setMode = useCallback((next) => {
    setModeState(next);
    AsyncStorage.setItem(KEY, next).catch(() => {});
  }, []);

  const scheme = mode === "system" ? (system === "dark" ? "dark" : "light") : mode;
  const value = useMemo(
    () => ({ mode, setMode, scheme, colors: scheme === "dark" ? darkColors : lightColors }),
    [mode, setMode, scheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}

// Usage: const styles = useStyles(makeStyles); where makeStyles = (c) => ({ ... }).
export function useStyles(factory) {
  const { colors } = useTheme();
  return useMemo(() => StyleSheet.create(factory(colors)), [colors, factory]);
}
