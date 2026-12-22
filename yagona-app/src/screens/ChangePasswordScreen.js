import { useState } from "react";
import { changePassword } from "../api";
import { EmptyState, Field, Notice, PasswordRevealButton, PrimaryButton, Screen } from "../components/ui";
import { useLanguage } from "../i18n/LanguageContext";

// `forced` is the first-login mode: no way back, the app stays closed until the password is changed.
export default function ChangePasswordScreen({ navigation, forced = false, onDone }) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit() {
    const found = {};
    if (!current) found.current = t("passwordRequired");
    if (next.length < 8) found.next = t("passwordMin");
    if (next !== repeat) found.repeat = t("passwordMismatch");
    setErrors(found);
    setError("");
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await changePassword(current, next);
      if (forced) {
        onDone?.();
        return;
      }
      setDone(true);
    } catch (err) {
      setError(err.message === "NETWORK_TIMEOUT" ? t("noConnection") : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Screen title={t("changePassword")} onBack={navigation.goBack}>
        <EmptyState icon="lock-closed-outline" title={t("passwordChanged")} />
        <PrimaryButton title={t("done")} onPress={navigation.goBack} />
      </Screen>
    );
  }

  const back = forced ? undefined : navigation.goBack;
  const reveal = <PasswordRevealButton visible={show} onPress={() => setShow((v) => !v)} />;

  return (
    <Screen
      title={forced ? t("mustChangePassword") : t("changePassword")}
      onBack={back}
      footer={<PrimaryButton title={t("save")} onPress={submit} busy={busy} />}
    >
      <Notice>{error}</Notice>
      {forced ? <Notice tone="info">{t("mustChangePasswordHint")}</Notice> : null}
      <Field
        label={t("currentPassword")}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry={!show}
        leftIcon="lock-closed-outline"
        rightAction={reveal}
        error={errors.current}
        textContentType="password"
      />
      <Field
        label={t("newPassword")}
        value={next}
        onChangeText={setNext}
        secureTextEntry={!show}
        leftIcon="key-outline"
        error={errors.next}
        textContentType="newPassword"
      />
      <Field
        label={t("repeatPassword")}
        value={repeat}
        onChangeText={setRepeat}
        secureTextEntry={!show}
        leftIcon="key-outline"
        error={errors.repeat}
        textContentType="newPassword"
      />
      <Notice tone="info">{t("passwordRules")}</Notice>
    </Screen>
  );
}
