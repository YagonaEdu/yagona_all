import { useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { Card, Chips, ListRow, Pill, ProgressBar, Screen, Segmented } from "../../components/ui";
import { formatDayMonth, formatMoney, isSameDay } from "../../home/formatters";
import { openLink } from "../../openLink";
import { useLanguage } from "../../i18n/LanguageContext";
import AcceptPaymentSheet from "../sheets/AcceptPaymentSheet";
import { combine, listPath, useQuery } from "../useQuery";
import { CallButton, QueryState, StatGrid, StatTile, invoiceStatus, statusPill } from "../ui";
import { space, type, useStyles, useTheme } from "../../theme";

// Translation keys; Click and Payme are brand names and stay as they are.
const METHOD_KEYS = { cash: "ownMethodCash", card: "ownMethodCard", bank_transfer: "ownMethodBank" };
const METHOD_NAMES = { click: "Click", payme: "Payme" };

export default function OwnerFinanceScreen({ route, navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const [tab, setTab] = useState(route.params?.tab || "invoices");
  const [filter, setFilter] = useState(route.params?.filter || "open");
  const invoices = useQuery(listPath("/invoices", { ordering: "-due_at" }), { list: true });
  const payments = useQuery(listPath("/payments", { ordering: "-paid_at" }), { list: true });
  const students = useQuery(listPath("/students"), { list: true });
  const all = combine(invoices, payments, students);
  const [payInvoice, setPayInvoice] = useState(null);

  // Tiles on the summary open this tab with a preset filter.
  useEffect(() => {
    const { tab: nextTab, filter: nextFilter } = route.params || {};
    if (!nextTab && !nextFilter) return;
    if (nextFilter) {
      setTab("invoices");
      setFilter(nextFilter);
    } else {
      setTab(nextTab);
    }
    navigation.setParams({ tab: undefined, filter: undefined });
  }, [route.params, navigation]);

  const now = useMemo(() => new Date(), [invoices.data]);
  const studentOf = (id) => (students.data || []).find((s) => String(s.id) === String(id));
  const studentName = (id) => studentOf(id)?.full_name || t("ownStudent");
  const rows = (invoices.data || []).map((inv) => ({ ...inv, shownStatus: invoiceStatus(inv, now) }));
  const currency = rows[0]?.currency || "UZS";
  const money = (value, cur) => formatMoney(value, cur || currency, language);
  const sum = (list, field) => list.reduce((total, item) => total + (Number(item[field]) || 0), 0);
  const open = rows.filter((inv) => ["issued", "partially_paid", "overdue"].includes(inv.shownStatus));
  const overdue = rows.filter((inv) => inv.shownStatus === "overdue");
  const filtered =
    filter === "open" ? open : filter === "all" ? rows : rows.filter((inv) => inv.shownStatus === filter);
  const paymentList = payments.data || [];
  const succeeded = paymentList.filter((p) => p.status === "succeeded");
  // Issued (not void) invoices: how much of what was billed has come in.
  const billed = rows.filter((inv) => inv.status !== "void" && inv.status !== "draft");
  const billedTotal = sum(billed, "amount");
  const billedPaid = billedTotal - sum(billed, "balance");
  // Payments grouped by day, newest first, with the day's total: the owner's
  // usual question is "how much came in today / yesterday".
  const dayLabel = (date) => {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (isSameDay(date, now)) return t("dz_today");
    if (isSameDay(date, yesterday)) return t("dz_yesterday");
    return formatDayMonth(date, language);
  };
  const paymentDays = [];
  paymentList.forEach((payment) => {
    const date = payment.paid_at ? new Date(payment.paid_at) : null;
    const key = date ? date.toDateString() : "none";
    let group = paymentDays.find((g) => g.key === key);
    if (!group) {
      group = { key, label: date ? dayLabel(date) : "—", items: [], total: 0 };
      paymentDays.push(group);
    }
    group.items.push(payment);
    if (payment.status === "succeeded") group.total += Number(payment.amount) || 0;
  });
  const methodLabel = (method) => (METHOD_KEYS[method] ? t(METHOD_KEYS[method]) : METHOD_NAMES[method] || method);

  return (
    <Screen title={t("ownTabFinance")} refreshing={all.refreshing} onRefresh={all.refresh}>
      <QueryState query={invoices} skeletons={1} height={132}>
        <StatGrid>
          <StatTile
            icon="hourglass-outline"
            tone="blue"
            label={t("ownToCollect")}
            value={sum(open, "balance")}
            format={(n) => money(n)}
            hint={t("ownInvoicesCount", { count: open.length })}
          />
          <StatTile
            icon="alert-circle-outline"
            tone={overdue.length ? "red" : "gray"}
            label={t("ownOverdue")}
            value={sum(overdue, "balance")}
            format={(n) => money(n)}
            hint={t("ownInvoicesCount", { count: overdue.length })}
            hintTone={overdue.length ? "red" : undefined}
          />
        </StatGrid>
      </QueryState>

      {billedTotal > 0 ? (
        <View style={styles.share}>
          <ProgressBar value={billedPaid / billedTotal} color={colors.teal} height={6} />
          <Text style={styles.shareText}>
            {t("dz_collectedShare", { paid: money(billedPaid), total: money(billedTotal) })}
          </Text>
        </View>
      ) : null}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "invoices", label: t("ownInvoices") },
          { value: "payments", label: t("ownPayments") },
        ]}
      />

      {tab === "invoices" ? (
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: "open", label: t("ownInvOpen"), count: open.length },
            { value: "overdue", label: t("ownInvOverdue"), count: overdue.length },
            { value: "paid", label: t("ownInvPaid") },
            { value: "all", label: t("all") },
          ]}
        />
      ) : null}
      {tab === "invoices" && open.length ? <Text style={styles.total}>{t("ownTapToPay")}</Text> : null}

      {tab === "invoices" ? (
        <QueryState
          query={combine(invoices, students)}
          skeletons={4}
          empty={!filtered.length}
          emptyIcon="receipt-outline"
          emptyTitle={t("ownNoInvoicesFilter")}
        >
          <Card>
            {filtered.map((inv, index) => {
              const status = statusPill(t, "invoice", inv.shownStatus);
              const partly = Number(inv.paid_amount) > 0 && inv.shownStatus !== "paid";
              const phone = inv.shownStatus === "overdue" ? studentOf(inv.student)?.phone : null;
              return (
                <ListRow
                  key={inv.id}
                  icon="receipt-outline"
                  iconTone={status.tone === "red" ? "red" : status.tone === "teal" ? "teal" : undefined}
                  title={studentName(inv.student)}
                  subtitle={[
                    partly
                      ? t("ownLeftOf", { left: money(inv.balance, inv.currency), total: money(inv.amount, inv.currency) })
                      : money(inv.amount, inv.currency),
                    inv.due_at ? t("dueOn", { date: formatDayMonth(new Date(inv.due_at), language) }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  right={
                    <View style={styles.rowEnd}>
                      {/* Overdue with a phone: the red icon already says
                          "overdue", so the row keeps room for the name and
                          a call button. */}
                      {phone ? null : <Pill label={status.label} tone={status.tone} />}
                      {phone ? (
                        <CallButton
                          label={`${t("dz_call")}: ${studentName(inv.student)}`}
                          onPress={() => openLink(`tel:+${String(phone).replace(/\D/g, "")}`)}
                        />
                      ) : null}
                    </View>
                  }
                  onPress={Number(inv.balance) > 0 && inv.status !== "void" ? () => setPayInvoice(inv) : undefined}
                  last={index === filtered.length - 1}
                />
              );
            })}
          </Card>
        </QueryState>
      ) : (
        <QueryState
          query={all}
          skeletons={4}
          empty={!paymentList.length}
          emptyIcon="cash-outline"
          emptyTitle={t("ownNoPayments")}
        >
          <View style={styles.block}>
            <Text style={styles.total}>{t("ownPaymentsTotal", { amount: money(sum(succeeded, "amount")) })}</Text>
            {paymentDays.map((day) => (
              <View key={day.key} style={styles.block}>
                <View style={styles.dayHead}>
                  <Text style={styles.dayName}>{day.label}</Text>
                  <Text style={styles.dayTotal}>{money(day.total)}</Text>
                </View>
                <Card>
                  {day.items.map((payment, index) => {
                    const invoice = rows.find((inv) => String(inv.id) === String(payment.invoice));
                    const status = statusPill(t, "payment", payment.status);
                    return (
                      <ListRow
                        key={payment.id}
                        icon={payment.method === "cash" ? "cash-outline" : "card-outline"}
                        iconTone={payment.status === "succeeded" ? "teal" : undefined}
                        title={invoice ? studentName(invoice.student) : t("ownStudent")}
                        subtitle={[methodLabel(payment.method), invoice?.number].filter(Boolean).join(" · ")}
                        right={
                          <View style={styles.amountCol}>
                            <Text style={styles.amount}>{money(payment.amount, invoice?.currency)}</Text>
                            {payment.status === "succeeded" ? null : <Pill label={status.label} tone={status.tone} />}
                          </View>
                        }
                        last={index === day.items.length - 1}
                      />
                    );
                  })}
                </Card>
              </View>
            ))}
          </View>
        </QueryState>
      )}
      <AcceptPaymentSheet
        invoice={payInvoice}
        studentName={payInvoice ? studentName(payInvoice.student) : ""}
        onClose={() => setPayInvoice(null)}
        onPaid={() => {
          invoices.refresh();
          payments.refresh();
        }}
      />
    </Screen>
  );
}

const makeStyles = (c) => ({
  block: { gap: space[2] },
  share: { gap: space[2] },
  shareText: { ...type.caption, fontSize: 13, fontFamily: "Inter_500Medium", color: c.textSecondary },
  rowEnd: { flexDirection: "row", alignItems: "center", gap: space[2] },
  amountCol: { alignItems: "flex-end", gap: 4 },
  amount: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary, fontVariant: ["tabular-nums"] },
  dayHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: space[2] },
  dayName: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary },
  dayTotal: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.teal, fontVariant: ["tabular-nums"] },
  total: { ...type.bodySmall, color: c.textSecondary, fontFamily: "Inter_600SemiBold" },
});
