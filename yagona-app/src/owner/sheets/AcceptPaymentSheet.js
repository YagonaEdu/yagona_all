import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../../api";
import { BottomSheet, Chips, Field, Notice, PrimaryButton } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { formatMoney } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles } from "../../theme";
import { errorText } from "../format";

const METHODS = ["cash", "card", "click", "payme", "bank_transfer"];
const METHOD_KEYS = { cash: "ownMethodCash", card: "ownMethodCard", bank_transfer: "ownMethodBank" };
const METHOD_NAMES = { click: "Click", payme: "Payme" };

// A new key every time the sheet opens: a double tap or a retry after a dropped
// connection reaches the server with the same key, and record_payment books it once.
function newIdempotencyKey(invoiceId) {
  return `app-${invoiceId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function digitsOnly(text) {
  return String(text || "").replace(/\D/g, "");
}

// Records a payment taken at the front desk against one invoice.
// `invoice` null = closed; the parent keeps it in state while the sheet is open.
export default function AcceptPaymentSheet({ invoice, studentName, onClose, onPaid }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const toast = useToast();
  const invoiceId = invoice?.id || null;
  const balance = Math.round(Number(invoice?.balance) || 0);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [note, setNote] = useState("");
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!invoiceId) return;
    setAmount(String(balance));
    setMethod("cash");
    setNote("");
    setKey(newIdempotencyKey(invoiceId));
    setError("");
    setFailure("");
    // Only when another invoice is opened: a refresh behind the sheet must not wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const money = (value) => formatMoney(value, invoice?.currency, language);
  const methodLabel = (value) => (METHOD_KEYS[value] ? t(METHOD_KEYS[value]) : METHOD_NAMES[value] || value);

  async function submit() {
    const value = Number(digitsOnly(amount));
    if (!value) return setError(t("ownAmountRequired"));
    if (value > balance) return setError(t("ownAmountTooBig", { amount: money(balance) }));
    setError("");
    setFailure("");
    setBusy(true);
    try {
      await api.post("/payments", {
        invoice: invoiceId,
        amount: String(value),
        method,
        idempotency_key: key,
        note: note.trim(),
      });
      toast(t("ownPaymentSaved", { amount: money(value) }));
      onPaid?.();
      onClose();
    } catch (err) {
      const text = errorText(t, err);
      setFailure(err?.status === 400 ? err.message : `${text.title}. ${text.body}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      visible={Boolean(invoice)}
      onClose={busy ? () => {} : onClose}
      title={t("ownAcceptPayment")}
      subtitle={[studentName, invoice?.number].filter(Boolean).join(" · ")}
    >
      {invoice ? (
        <View style={styles.body}>
          <View style={styles.balance}>
            <Text style={styles.balanceLabel}>{t("ownBalanceDue")}</Text>
            <Text style={styles.balanceValue}>{money(balance)}</Text>
          </View>
          <Notice>{failure}</Notice>
          <Field
            label={t("ownAmount")}
            value={amount}
            onChangeText={(text) => {
              setAmount(digitsOnly(text));
              setError("");
            }}
            error={error}
            keyboardType="number-pad"
            inputMode="numeric"
            editable={!busy}
          />
          <Text style={styles.label}>{t("ownMethod")}</Text>
          <Chips value={method} onChange={setMethod} options={METHODS.map((value) => ({ value, label: methodLabel(value) }))} />
          <Field label={t("ownNoteOptional")} value={note} onChangeText={setNote} editable={!busy} />
          <PrimaryButton title={t("ownConfirmPayment")} icon="checkmark" tone="teal" onPress={submit} busy={busy} />
        </View>
      ) : null}
    </BottomSheet>
  );
}

const makeStyles = (c) => ({
  body: { gap: space[3], paddingBottom: space[2] },
  balance: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: space[4],
    borderRadius: radius.l,
    backgroundColor: c.softBlue,
  },
  balanceLabel: { ...type.bodySmall, color: c.textSecondary },
  balanceValue: { ...type.h3, color: c.textPrimary },
  label: { fontSize: 13, lineHeight: 16, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
});
