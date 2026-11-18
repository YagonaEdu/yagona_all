import { useRef, useState } from "react";
import { Animated, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { login, loginDemo } from "../api";
import { API_ORIGIN } from "../config";
import { Field, Notice, PasswordRevealButton, PrimaryButton, TextAction, YagonaLogo } from "../components/ui";
import { FadeIn, useShake } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { useLayout } from "../layout";
import { applyIdentifierInput, isPhoneIdentifier, toPhoneDigits } from "../phone";
import { radius, space, type, useStyles } from "../theme";

const LANGUAGES = [
  { code: "uz", label: "UZ" },
  { code: "ru", label: "RU" },
  { code: "en", label: "EN" },
];

// Small segmented control, the same look as the system one.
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
            hitSlop={4}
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

// One quiet column: logo, title, two fields, one button. Nothing decorative.
export default function LoginScreen({ onLoggedIn }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { gutter, height } = useLayout();
  const short = height < 700;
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

  return (
    <View style={styles.root}>
      {/* A soft wash in the logo's own colours (blue into teal), fading to the page. */}
      <View pointerEvents="none" style={styles.wash} />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + space[3],
            paddingBottom: insets.bottom + space[4],
            paddingHorizontal: gutter,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topBar}>
          <LanguageSwitch />
        </View>

        <FadeIn offset={8} duration={220} style={[styles.column, short ? styles.columnShort : styles.columnTall]}>
          <YagonaLogo size={short ? 40 : 48} />
          <Text style={[styles.title, short && styles.titleShort]} accessibilityRole="header">
            {t("dz_loginTitle")}
          </Text>
          <Text style={styles.lead}>{t("dz_loginLead")}</Text>

          <Animated.View style={[styles.form, shakeStyle]}>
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
            <PrimaryButton title={t("signIn")} onPress={submit} busy={busy} />
            <TextAction title={t("loginDemo")} onPress={enterDemo} align="center" />
          </Animated.View>
        </FadeIn>

        <Text style={styles.footer}>{t("noAccount")}</Text>
        {__DEV__ ? <Text style={styles.apiHint}>{API_ORIGIN}</Text> : null}
      </ScrollView>
    </View>
  );
}

const makeStyles = (c) => ({
  root: { flex: 1, backgroundColor: c.scheme === "dark" ? c.background : "#FFFFFF" },
  wash: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "62%",
    backgroundImage:
      c.scheme === "dark"
        ? "linear-gradient(180deg, #1B2B66 0%, rgba(18,153,139,0.10) 45%, rgba(11,19,48,0) 100%)"
        : "linear-gradient(180deg, #E4EEFF 0%, #E8F6F3 42%, rgba(255,255,255,0) 100%)",
  },
  flex: { flex: 1 },
  content: { flexGrow: 1 },
  topBar: { flexDirection: "row", justifyContent: "flex-end" },
  // A comfortable reading width on every screen; on tall screens the form
  // sits a little above the middle, where the eye lands first.
  column: { width: "100%", maxWidth: 400, alignSelf: "center" },
  columnTall: { marginTop: "auto", marginBottom: "auto", paddingVertical: space[6] },
  columnShort: { paddingTop: space[4], paddingBottom: space[4] },
  title: { ...type.h1, fontSize: 28, lineHeight: 34, color: c.textPrimary, marginTop: space[6] },
  titleShort: { fontSize: 24, lineHeight: 30, marginTop: space[4] },
  lead: { ...type.body, color: c.textSecondary, marginTop: space[2] },
  form: { gap: space[3], marginTop: space[6] },
  langs: { flexDirection: "row", padding: 2, borderRadius: radius.s + 2, backgroundColor: c.segment },
  lang: { minWidth: 40, minHeight: 32, borderRadius: radius.s, alignItems: "center", justifyContent: "center" },
  langActive: { backgroundColor: c.surface },
  langLabel: { ...type.caption, color: c.textSecondary },
  langLabelActive: { color: c.textPrimary, fontFamily: "Inter_600SemiBold" },
  footer: {
    ...type.bodySmall,
    color: c.textMuted,
    textAlign: "center",
    maxWidth: 360,
    alignSelf: "center",
    marginTop: space[4],
  },
  apiHint: { ...type.caption, color: c.textMuted, textAlign: "center", marginTop: space[2] },
});
