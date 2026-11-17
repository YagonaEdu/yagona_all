import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { BrandPattern } from "../components/BrandPattern";
import { Card, EmptyState, IconButton, Pill, PrimaryButton, Screen, SectionTitle, Skeleton } from "../components/ui";
import { useStudentHome } from "../home/StudentHomeProvider";
import { formatDayMonth, formatMoney, formatMonthYear } from "../home/formatters";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

export const UNPAID = new Set(["issued", "partially_paid", "overdue"]);

export function invoiceStatus(t, status) {
  if (status === "paid") return { label: t("paid"), tone: "teal" };
  if (status === "overdue") return { label: t("paymentOverdue"), tone: "red" };
  if (status === "partially_paid") return { label: t("partiallyPaid"), tone: "amber" };
  if (status === "void") return { label: t("void"), tone: "gray" };
  return { label: t("notPaid"), tone: "amber" };
}

export default function PaymentScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { loading, refreshing, refresh, sources, view } = useStudentHome();
  const invoices = [...(sources?.invoices || [])].sort((a, b) => new Date(b.due_at) - new Date(a.due_at));
  const payment = view?.payment;
  const due = payment && !payment.error ? payment : null;
  const firstUnpaid = invoices
    .filter((item) => UNPAID.has(item.status))
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at))[0];
  const sub = view?.subscription && !view.subscription.error ? view.subscription : null;

  return (
    <Screen
      title={t("payment")}
      onBack={navigation.goBack}
      refreshing={refreshing}
      onRefresh={refresh}
      right={<IconButton icon="receipt-outline" label={t("history")} onPress={() => navigation.navigate("Invoice", { history: true })} />}
    >
      {loading ? <Skeleton height={190} /> : null}
      {/* Due amount: navy while it is simply due, red only once it is late.
          A permanent red block made every visit feel like a warning. */}
      {due ? (
        <View style={[styles.due, due.overdue && styles.dueLate]}>
          <BrandPattern size={180} opacity={due.overdue ? 0.12 : 0.2} style={styles.duePattern} />
          <Text style={styles.dueLabel}>{due.overdue ? t("paymentOverdue") : t("toPay")}</Text>
          <Text style={styles.dueAmount} numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(due.total, due.currency, language)}
          </Text>
          <Text style={styles.dueSub}>
            {[firstUnpaid?.description, t("dz_dueBy", { date: formatDayMonth(due.dueAt, language) })].filter(Boolean).join(" · ")}
          </Text>
          <PrimaryButton
            title={t("payNow")}
            tone="light"
            onPress={() => firstUnpaid && navigation.navigate("Invoice", { id: firstUnpaid.id })}
          />
        </View>
      ) : !loading ? (
        <View style={styles.ok}>
          <Ionicons name="checkmark-circle" size={22} color={colors.teal} />
          <Text style={styles.okText}>{t("noDebt")}</Text>
        </View>
      ) : null}

      {/* The package as lessons you can count: one mark per lesson, used ones
          filled. Easier to read than "5 / 12" in a grey tile. */}
      {sub ? (
        <Card style={styles.pack}>
          <View style={styles.packHead}>
            <View style={styles.flex}>
              <Text style={styles.statLabel}>{sub.total ? t("dz_lessonsLeftTitle") : sub.name || t("myPackage")}</Text>
              <Text style={[styles.statValue, sub.urgent && styles.urgent]}>
                {sub.total
                  ? t("dz_lessonsLeftOf", { left: sub.remaining, total: sub.total })
                  : sub.endsOn
                    ? formatDayMonth(sub.endsOn, language)
                    : "—"}
              </Text>
            </View>
            <Pill
              label={sub.status === "expired" ? t("packageExpired") : t("packageActive")}
              tone={sub.status === "expired" ? "red" : sub.urgent ? "amber" : "teal"}
            />
          </View>
          {sub.total && sub.total <= 40 ? (
            <View style={styles.marks} accessibilityElementsHidden>
              {Array.from({ length: sub.total }, (_, i) => (
                <View
                  key={i}
                  style={[
                    styles.mark,
                    i < sub.total - sub.remaining && styles.markUsed,
                    i >= sub.total - sub.remaining && sub.urgent && styles.markUrgent,
                  ]}
                />
              ))}
            </View>
          ) : null}
          {sub.name && sub.total ? <Text style={styles.packName}>{sub.name}</Text> : null}
        </Card>
      ) : null}

      <SectionTitle title={t("invoices")} />
      {!loading && !invoices.length ? <EmptyState icon="receipt-outline" title={t("noInvoices")} /> : null}
      {/* Invoices as a statement: month on the left, amount on the right. */}
      {invoices.length ? (
        <Card style={styles.statement}>
          {invoices.map((invoice, index) => {
            const status = invoiceStatus(t, invoice.status);
            return (
              <Pressable
                key={invoice.id}
                onPress={() => navigation.navigate("Invoice", { id: invoice.id })}
                accessibilityRole="button"
                accessibilityLabel={`${invoice.number}. ${status.label}`}
                style={({ pressed }) => [styles.invoice, index > 0 && styles.invoiceDivider, pressed && styles.pressed]}
              >
                <View style={styles.flex}>
                  <Text style={styles.invTitle} numberOfLines={1}>
                    {invoice.due_at ? capitalize(monthTitle(new Date(invoice.due_at), language)) : invoice.number}
                  </Text>
                  <Text style={styles.invSub} numberOfLines={1}>
                    {invoice.description || t("tuition")}
                  </Text>
                </View>
                <View style={styles.side}>
                  <Text style={styles.invAmount}>{formatMoney(invoice.amount, "", language)}</Text>
                  <Text style={[styles.invStatus, { color: colors[status.tone] || colors.textSecondary }]}>{status.label}</Text>
                </View>
              </Pressable>
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}

function capitalize(text) {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

export function monthTitle(date, language) {
  return formatMonthYear(date, language);
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  due: { backgroundColor: c.brandSurface, borderRadius: radius.xxl, padding: space[5], gap: space[2], overflow: "hidden" },
  dueLate: { backgroundColor: c.red },
  duePattern: { position: "absolute", right: -60, top: -60 },
  dueLabel: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.8)" },
  dueAmount: { fontSize: 36, lineHeight: 44, fontFamily: "Inter_700Bold", color: "#FFFFFF", fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
  dueSub: { ...type.bodySmall, color: "rgba(255,255,255,0.85)", marginBottom: space[2] },
  ok: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2] },
  okText: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary, flex: 1 },
  pack: { gap: space[3] },
  packHead: { flexDirection: "row", alignItems: "flex-start", gap: space[3] },
  packName: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  marks: { flexDirection: "row", flexWrap: "wrap", gap: 4 },
  mark: { width: 14, height: 14, borderRadius: 4, backgroundColor: c.softTeal, borderWidth: 1, borderColor: c.teal },
  markUsed: { backgroundColor: c.track, borderColor: c.track },
  markUrgent: { backgroundColor: c.softAmber, borderColor: c.amber },
  statLabel: { fontSize: 13, fontFamily: "Inter_500Medium", color: c.textSecondary },
  statValue: { ...type.h2, color: c.textPrimary, fontVariant: ["tabular-nums"], marginTop: 2 },
  urgent: { color: c.amber },
  statement: { padding: 0, overflow: "hidden" },
  invoice: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], minHeight: 64 },
  invoiceDivider: { borderTopWidth: 1, borderTopColor: c.border },
  invTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  invSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  side: { alignItems: "flex-end", gap: 2 },
  invAmount: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary, fontVariant: ["tabular-nums"] },
  invStatus: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
});
