import { useMemo, useRef, useState } from "react";
import { Dimensions, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { login, loginDemo } from "../api";
import { API_ORIGIN } from "../config";
import {
  Field,
  Notice,
  PasswordRevealButton,
  PrimaryButton,
  TextAction,
  YagonaLogo,
} from "../components/ui";
import { BrandPattern } from "../components/BrandPattern";
import { useLanguage } from "../i18n/LanguageContext";
import { applyIdentifierInput, isPhoneIdentifier, toPhoneDigits } from "../phone";
import { space, type, useStyles } from "../theme";

const SCREEN = Dimensions.get("screen");

export default function LoginScreen({ onLoggedIn }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const passwordRef = useRef(null);
  const identifierRef = useRef(null);
  const layout = useMemo(() => {
    const compact = SCREEN.height < 720;
    return {
      compact,
      logoSize: compact ? 44 : 52,
      sidePad: Math.max(20, Math.min(28, Math.round(SCREEN.width * 0.06))),
      topPad: compact ? space[6] : space[10],
    };
  }, []);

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
    if (!validate()) return;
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
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: layout.sidePad,
            paddingTop: layout.topPad,
            paddingBottom: space[8],
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {/* Logo lockup and the girih ornament instead of a floating emblem and
            "Welcome!": the screen says plainly where you are and what to type. */}
        <BrandPattern size={260} opacity={0.18} style={styles.pattern} />
        <View style={styles.brand}>
          <View style={styles.lockup}>
            <YagonaLogo size={layout.logoSize} />
            <Text style={styles.wordmark}>Yagona</Text>
          </View>
          <Text style={[styles.title, layout.compact && styles.titleCompact]}>{t("dz_loginTitle")}</Text>
          <Text style={styles.lead}>{t("dz_loginLead")}</Text>
        </View>

        <View style={styles.form}>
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
            placeholder={phoneMode ? "+998 90 123 45 67" : t("identifierPlaceholder")}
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
              <PasswordRevealButton
                visible={showPassword}
                onPress={() => setShowPassword((value) => !value)}
              />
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
        </View>
        <Text style={styles.footer}>{t("noAccount")}</Text>
        {__DEV__ ? <Text style={styles.apiHint}>{API_ORIGIN}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  safe: {
    flex: 1,
    backgroundColor: c.background,
  },
  flex: { flex: 1 },
  content: {
    overflow: "hidden",
    width: "100%",
    maxWidth: 430,
    alignSelf: "center",
    flexGrow: 1,
  },
  pattern: { position: "absolute", right: -90, top: -70 },
  brand: {
    alignItems: "flex-start",
    marginBottom: space[8],
    gap: space[2],
  },
  lockup: { flexDirection: "row", alignItems: "center", gap: space[2] },
  wordmark: { fontSize: 22, lineHeight: 28, fontFamily: "Inter_700Bold", color: c.textPrimary, letterSpacing: 0.4 },
  title: {
    ...type.h1,
    fontSize: 32,
    lineHeight: 38,
    color: c.textPrimary,
    marginTop: space[8],
  },
  titleCompact: {
    fontSize: 26,
    lineHeight: 32,
  },
  lead: {
    ...type.body,
    color: c.textSecondary,
  },
  form: {
    width: "100%",
    gap: space[3],
  },
  footer: {
    ...type.bodySmall,
    color: c.textSecondary,
    textAlign: "center",
    marginTop: "auto",
    paddingTop: space[8],
  },
  apiHint: {
    ...type.caption,
    color: c.textMuted,
    textAlign: "center",
    marginTop: space[2],
  },
});
