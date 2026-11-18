import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { login, loginDemo } from "../api";
import { API_ORIGIN } from "../config";
import { Field, Notice, PasswordRevealButton, PrimaryButton, TextAction, YagonaLogo } from "../components/ui";
import { BRAND_GRADIENT, BrandPattern, GirihStar } from "../components/BrandPattern";
import { FadeIn, PopIn, motionOff, useShake } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { useLayout } from "../layout";
import { applyIdentifierInput, isPhoneIdentifier, toPhoneDigits } from "../phone";
import { cardShadow, radius, space, type, useStyles, useTheme } from "../theme";

const LANGUAGES = [
  { code: "uz", label: "UZ" },
  { code: "ru", label: "RU" },
  { code: "en", label: "EN" },
];

// The girih ornament turns very slowly behind the brand panel: alive, never busy.
function TurningPattern({ size, opacity, style }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionOff()) return undefined;
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: 90000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <Animated.View pointerEvents="none" style={[style, { transform: [{ rotate }] }]}>
      <BrandPattern size={size} opacity={opacity} />
    </Animated.View>
  );
}

function LanguageSwitch() {
  const styles = useStyles(makeStyles);
  const { language, setLanguage } = useLanguage();
  return (
    <View style={styles.langs} accessibilityRole="radiogroup">
      {LANGUAGES.map((item) => {
        const active = item.code === language;
        return (
          <Pressable
            key={item.code}
            onPress={() => setLanguage(item.code)}
            hitSlop={6}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
            style={[styles.lang, active && styles.langActive]}
          >
            <Text style={[styles.langLabel, active && styles.langLabelActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function LoginScreen({ onLoggedIn }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const { width, height, gutter } = layout;
  // Two columns only when the screen is wide AND lying down (iPad landscape,
  // phones turned sideways); an iPad held upright keeps the phone layout.
  const wide = layout.wide && layout.landscape;
  // Small phones (iPhone SE, short Androids) get a tighter panel so the form
  // and the Sign in button stay on the first screen.
  const short = height < 700;
  const side = wide ? space[8] : Math.max(gutter, Math.min(28, Math.round(width * 0.06)));
  const passwordRef = useRef(null);
  const identifierRef = useRef(null);
  const [shakeStyle, shake] = useShake();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const phoneMode = isPhoneIdentifier(identifier);

  function validate() {
    const next = {};
    if (!identifier.trim()) next.identifier = t("identifierRequired");
    if (!password) next.password = t("passwordRequired");
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function enterDemo() {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await loginDemo();
      onLoggedIn();
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setError("");
    setInfo("");
    if (!validate()) {
      shake();
      return;
    }
    setBusy(true);
    try {
      await login(phoneMode ? toPhoneDigits(identifier) : identifier.trim(), password);
      onLoggedIn();
    } catch (err) {
      if (err.message === "NETWORK_TIMEOUT") {
        // Plain words for students; the server address only in developer builds.
        setError(__DEV__ ? `${t("noConnection")}\n${t("serverAddress", { url: API_ORIGIN })}` : t("noConnection"));
      } else {
        setError(err.message || t("loginFailed"));
      }
      shake();
    } finally {
      setBusy(false);
    }
  }

  const hero = (
    <View
      style={[
        styles.hero,
        wide ? styles.heroWide : styles.heroTall,
        { paddingTop: insets.top + (short ? space[3] : space[5]), paddingHorizontal: side },
        !wide && { paddingBottom: short ? space[10] + space[2] : space[12] + space[4] },
      ]}
    >
      <TurningPattern size={wide ? 420 : 300} opacity={wide ? 0.14 : 0.2} style={styles.patternBig} />
      <TurningPattern size={140} opacity={0.14} style={styles.patternSmall} />

      <View style={styles.heroTop}>
        <PopIn style={styles.lockup}>
          <View style={[styles.logoTile, short && styles.logoTileShort]}>
            <YagonaLogo size={short ? 26 : 30} />
          </View>
          <Text style={styles.wordmark}>Yagona</Text>
        </PopIn>
        <LanguageSwitch />
      </View>

      <FadeIn delay={80} offset={10} style={[styles.heroBody, short && styles.heroBodyShort, wide && styles.heroBodyWide]}>
        <View style={styles.tag}>
          <GirihStar size={10} color="#2BC4B0" />
          <Text style={styles.tagLabel}>{t("dz_loginTag")}</Text>
        </View>
        <Text style={[styles.title, short && styles.titleShort, wide && styles.titleWide]} accessibilityRole="header">
          {t("dz_loginTitle")}
        </Text>
        <Text style={[styles.lead, short && styles.leadShort]}>{t("dz_loginLead")}</Text>
      </FadeIn>
    </View>
  );

  const form = (
    <FadeIn delay={160} offset={24} style={[styles.cardWrap, wide ? styles.cardWrapWide : { paddingHorizontal: side }]}>
      <Animated.View style={[styles.card, short && styles.cardShort, shakeStyle]}>
        <Notice>{error}</Notice>
        <Notice tone="info">{info}</Notice>
        <Field
          label={t("identifier")}
          value={identifier}
          onChangeText={(value) => {
            setIdentifier((prev) => applyIdentifierInput(prev, value));
            setFieldErrors((current) => ({ ...current, identifier: undefined }));
          }}
          error={fieldErrors.identifier}
          // The label already says "Email / phone"; a short example never gets cut off.
          placeholder="+998 90 123 45 67"
          inputRef={identifierRef}
          keyboardType={phoneMode ? "phone-pad" : "email-address"}
          inputMode={phoneMode ? "tel" : "email"}
          autoComplete={phoneMode ? "tel" : "username"}
          textContentType={phoneMode ? "telephoneNumber" : "username"}
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus?.()}
          editable={!busy}
          leftIcon={phoneMode ? "call-outline" : "person-outline"}
        />
        <Field
          label={t("password")}
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={fieldErrors.password}
          placeholder={t("passwordPlaceholder")}
          secureTextEntry={!showPassword}
          autoComplete="password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          inputRef={passwordRef}
          editable={!busy}
          leftIcon="lock-closed-outline"
          rightAction={
            <PasswordRevealButton visible={showPassword} onPress={() => setShowPassword((value) => !value)} />
          }
        />
        <TextAction
          title={t("forgotPassword")}
          onPress={() => {
            setError("");
            setInfo(t("forgotHint"));
          }}
        />
        <PrimaryButton title={t("signIn")} icon="log-in-outline" onPress={submit} busy={busy} />
        <View style={styles.divider} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.dividerLine} />
          <Text style={styles.dividerLabel}>{t("dz_loginOr")}</Text>
          <View style={styles.dividerLine} />
        </View>
        <PrimaryButton title={t("loginDemo")} icon="play-circle-outline" variant="outline" onPress={enterDemo} disabled={busy} />
      </Animated.View>

      <View style={styles.footer}>
        <Ionicons name="information-circle-outline" size={18} color={colors.textMuted} />
        <Text style={styles.footerText}>{t("noAccount")}</Text>
      </View>
      {__DEV__ ? <Text style={styles.apiHint}>{API_ORIGIN}</Text> : null}
    </FadeIn>
  );

  const scrollProps = {
    keyboardShouldPersistTaps: "handled",
    keyboardDismissMode: Platform.OS === "ios" ? "interactive" : "on-drag",
    automaticallyAdjustKeyboardInsets: true,
    showsVerticalScrollIndicator: false,
  };

  // Tablets and landscape: the brand panel on the left, the form on the right.
  if (wide) {
    return (
      <View style={styles.wideRoot}>
        <StatusBar style="light" />
        {hero}
        <ScrollView
          {...scrollProps}
          style={styles.flex}
          contentContainerStyle={[
            styles.wideForm,
            { paddingTop: insets.top + space[6], paddingBottom: insets.bottom + space[6] },
          ]}
        >
          {form}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <ScrollView
        {...scrollProps}
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[6] }]}
      >
        {hero}
        {form}
      </ScrollView>
    </View>
  );
}

const makeStyles = (c) => ({
  root: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1 },
  content: { flexGrow: 1 },

  // ---------- brand panel ----------
  hero: {
    overflow: "hidden",
    backgroundColor: c.navy,
    backgroundImage: BRAND_GRADIENT,
  },
  heroTall: {
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  heroWide: {
    flex: 1,
    maxWidth: 520,
    paddingBottom: space[10],
    borderTopRightRadius: 32,
    borderBottomRightRadius: 32,
  },
  patternBig: { position: "absolute", right: -110, top: -60 },
  patternSmall: { position: "absolute", left: -78, bottom: -78 },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
  },
  lockup: { flexDirection: "row", alignItems: "center", gap: space[2] + 2 },
  logoTile: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 6px 16px -4px rgba(6, 14, 40, 0.45)",
  },
  logoTileShort: { width: 38, height: 38, borderRadius: 11 },
  wordmark: { fontSize: 21, lineHeight: 26, fontFamily: "Inter_700Bold", color: "#FFFFFF", letterSpacing: 0.3 },
  langs: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  lang: { minWidth: 38, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  langActive: { backgroundColor: "#FFFFFF" },
  langLabel: { ...type.caption, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.78)" },
  langLabelActive: { color: c.navy },
  heroBody: { marginTop: space[10], gap: space[2] + 2 },
  heroBodyShort: { marginTop: space[6], gap: space[2] },
  // Logo row stays at the top; the title sits in the middle of the free space.
  heroBodyWide: { marginTop: "auto", marginBottom: "auto", paddingTop: space[8] },
  tag: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[3],
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  tagLabel: { ...type.caption, color: "rgba(255,255,255,0.9)" },
  title: { fontSize: 32, lineHeight: 38, fontFamily: "Inter_700Bold", color: "#FFFFFF", letterSpacing: -0.4 },
  titleShort: { fontSize: 26, lineHeight: 32 },
  titleWide: { fontSize: 40, lineHeight: 46 },
  lead: { ...type.body, color: "rgba(255,255,255,0.78)", maxWidth: 420 },
  leadShort: { ...type.bodySmall },

  // ---------- form ----------
  cardWrap: { width: "100%", maxWidth: 480, alignSelf: "center", marginTop: -space[10], flexGrow: 1 },
  cardWrapWide: { marginTop: 0, flexGrow: 0, paddingHorizontal: space[8] },
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.xxl,
    padding: space[5],
    gap: space[3],
    borderWidth: c.scheme === "dark" ? 1 : 0,
    borderColor: c.border,
    ...cardShadow(c),
    shadowOpacity: c.scheme === "dark" ? 0 : 0.1,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 6,
  },
  cardShort: { padding: space[4], gap: space[2] + 2 },
  divider: { flexDirection: "row", alignItems: "center", gap: space[3], marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: c.border },
  dividerLabel: { ...type.caption, color: c.textMuted },
  footer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    marginTop: "auto",
    paddingTop: space[6],
    paddingHorizontal: space[2],
  },
  footerText: { ...type.bodySmall, color: c.textSecondary, flexShrink: 1 },
  apiHint: { ...type.caption, color: c.textMuted, textAlign: "center", marginTop: space[2] },

  // ---------- tablets / landscape ----------
  wideRoot: { flex: 1, flexDirection: "row", backgroundColor: c.background },
  wideForm: { flexGrow: 1, justifyContent: "center" },
});
