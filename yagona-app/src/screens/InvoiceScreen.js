import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Card, EmptyState, ListRow, Notice, Pill, PrimaryButton, Screen } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatDayMonth, formatMoney } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { UNPAID, invoiceStatus, monthTitle } from "./PaymentScreen";

const METHODS = [
  { id: "click", name: "Click", color: "#00A3E0" },
  { id: "payme", name: "Payme", color: "#33CCCC" },
  { id: "uzum", name: "Uzum Bank", color: "#7B3FE4" },
];

export default function InvoiceScreen({ navigation, route }) {
  const { t } = useLanguage();
  if (route.params?.history) return <History navigation={navigation} />;
  return <Invoice navigation={navigation} id={route.params?.id} t={t} />;
}

function Invoice({ navigation, id, t }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { language } = useLanguage();
  const { sources } = useStudentHome();
  const invoice = (sources?.invoices || []).find((item) => item.id === id);
  const [method, setMethod] = useState("click");
  const [notice, setNotice] = useState("");

  if (!invoice) {
    return (
      <Screen title={t("invoice")} onBack={navigation.goBack}>
        <EmptyState icon="receipt-outline" title={t("noInvoices")} />
      </Screen>
    );
  }

  const status = invoiceStatus(t, invoice.status);
  const open = UNPAID.has(invoice.status);
  const balance = invoice.balance ?? invoice.amount;

  return (
    <Screen
      title={t("invoice")}
      onBack={navigation.goBack}
      footer={
        open ? (
          <PrimaryButton
            title={t("payAmount", { amount: formatMoney(balance, invoice.currency, language) })}
            onPress={() => setNotice(t("paymentSoon"))}
          />
        ) : null
      }
    >
      <Card style={styles.head}>
        <Pill label={status.label} tone={status.tone} />
        <Text style={styles.amount}>{formatMoney(invoice.amount, invoice.currency, language)}</Text>
        <Text style={styles.sub}>{invoice.description || t("tuition")}</Text>
      </Card>
      <Card>
        <ListRow icon="document-text-outline" title={t("invoiceNumber")} subtitle={invoice.number} right={null} />
        {invoice.due_at ? (
          <ListRow
            icon="calendar-outline"
            tone="amber"
            title={monthTitle(new Date(invoice.due_at), language)}
            subtitle={t("dueOn", { date: formatDayMonth(new Date(invoice.due_at), language) })}
            right={null}
          />
        ) : null}
        <ListRow
          icon="wallet-outline"
          tone="teal"
          title={t("leftToPay")}
          subtitle={formatMoney(balance, invoice.currency, language)}
          right={null}
          last
        />
      </Card>
      {open ? (
        <>
          <Text style={styles.label}>{t("payMethod")}</Text>
          {METHODS.map((item) => {
            const active = method === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setMethod(item.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[styles.method, active && styles.methodOn]}
              >
                <View style={[styles.methodLogo, { backgroundColor: item.color }]}>
                  <Text style={styles.methodLetter}>{item.name[0]}</Text>
                </View>
                <Text style={styles.methodName}>{item.name}</Text>
                <Ionicons
                  name={active ? "radio-button-on" : "radio-button-off"}
                  size={22}
                  color={active ? colors.blue : colors.textSecondary}
                />
              </Pressable>
            );
          })}
          <Notice tone="info">{notice}</Notice>
        </>
      ) : null}
    </Screen>
  );
}

function History({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const { sources } = useStudentHome();
  const paid = (sources?.invoices || [])
    .filter((item) => item.status === "paid")
    .sort((a, b) => new Date(b.due_at) - new Date(a.due_at));
  return (
    <Screen title={t("history")} onBack={navigation.goBack}>
      {!paid.length ? <EmptyState icon="receipt-outline" title={t("noPayments")} /> : null}
      {paid.length ? (
        <Card>
          {paid.map((invoice, i) => (
            <ListRow
              key={invoice.id}
              icon="checkmark-circle-outline"
              tone="teal"
              title={formatMoney(invoice.amount, invoice.currency, language)}
              subtitle={[invoice.description || t("tuition"), invoice.due_at && formatDayMonth(new Date(invoice.due_at), language)]
                .filter(Boolean)
                .join(" · ")}
              onPress={() => navigation.navigate("Invoice", { id: invoice.id })}
              last={i === paid.length - 1}
            />
          ))}
        </Card>
      ) : null}
      <Text style={styles.sub}>{t("receiptsHint")}</Text>
    </Screen>
  );
}

const makeStyles = (c) => ({
  head: { gap: space[2], alignItems: "flex-start" },
  amount: { fontSize: 34, lineHeight: 42, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.bodySmall, color: c.textSecondary },
  label: { ...type.h3, color: c.textPrimary },
  method: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.l,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  methodOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  methodLogo: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  methodLetter: { color: "#FFFFFF", fontFamily: "Inter_700Bold", fontSize: 18 },
  methodName: { ...type.body, flex: 1, fontFamily: "Inter_700Bold", color: c.textPrimary },
});
