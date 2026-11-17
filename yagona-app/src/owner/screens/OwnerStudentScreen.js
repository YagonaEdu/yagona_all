import { Text, View } from "react-native";
import { Avatar, Card, ListRow, Pill, PrimaryButton, Screen, SectionTitle } from "../../components/ui";
import { formatDayMonth, formatMoney } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openLink } from "../../openLink";
import { formatUzPhone } from "../../phone";
import { combine, listPath, useQuery } from "../useQuery";
import { InfoRow, QueryState, formatFullDate, invoiceStatus, statusPill } from "../ui";
import { space, type, useStyles } from "../../theme";

export default function OwnerStudentScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const student = route.params?.student || {};
  const enrollments = useQuery(listPath("/enrollments", { student: student.id }), { list: true });
  const groups = useQuery(listPath("/groups"), { list: true });
  const invoices = useQuery(listPath("/invoices", { student: student.id, ordering: "-due_at" }), { list: true });
  const study = combine(enrollments, groups);
  const all = combine(enrollments, groups, invoices);
  const groupName = (id) => (groups.data || []).find((g) => String(g.id) === String(id))?.name || t("ownGroup");
  const pill = statusPill(t, "student", student.status);
  const debt = (invoices.data || [])
    .filter((inv) => !["paid", "void", "draft"].includes(inv.status))
    .reduce((sum, inv) => sum + (Number(inv.balance) || 0), 0);
  const currency = invoices.data?.[0]?.currency || "UZS";

  return (
    <Screen title={t("ownStudentCard")} onBack={navigation.goBack} refreshing={all.refreshing} onRefresh={all.refresh}>
      <Card style={styles.head}>
        <Avatar name={student.full_name} size={64} />
        <View style={styles.flex}>
          <Text style={styles.name}>{student.full_name}</Text>
          <Pill label={pill.label} tone={pill.tone} />
        </View>
      </Card>

      <Card>
        <InfoRow label={t("ownPhone")} value={student.phone ? formatUzPhone(student.phone) : ""} />
        <InfoRow label="Email" value={student.email} />
        <InfoRow label={t("ownBirthDate")} value={formatFullDate(student.birth_date, language)} />
        <InfoRow label={t("ownNotes")} value={student.notes} />
        <InfoRow label={t("ownJoined")} value={formatFullDate(student.created_at, language)} last />
      </Card>
      {student.phone ? (
        <PrimaryButton
          title={t("ownCall")}
          icon="call-outline"
          tone="teal"
          onPress={() => openLink(`tel:+${String(student.phone).replace(/\D/g, "")}`)}
        />
      ) : null}

      <SectionTitle title={t("ownStudentGroups")} />
      <QueryState
        query={study}
        skeletons={1}
        empty={enrollments.data && !enrollments.data.length}
        emptyIcon="layers-outline"
        emptyTitle={t("ownNoEnrollments")}
      >
        <Card>
          {(enrollments.data || []).map((item, index, list) => (
            <ListRow
              key={item.id}
              icon="layers-outline"
              tone={item.status === "active" ? "blue" : "gray"}
              title={groupName(item.group)}
              subtitle={item.joined_at ? t("ownSince", { date: formatFullDate(item.joined_at, language) }) : undefined}
              right={
                <Pill
                  label={item.status === "active" ? t("ownStActive") : t("ownStInactive")}
                  tone={item.status === "active" ? "teal" : "gray"}
                />
              }
              last={index === list.length - 1}
            />
          ))}
        </Card>
      </QueryState>

      <SectionTitle title={t("ownInvoices")} />
      <QueryState
        query={invoices}
        skeletons={2}
        empty={invoices.data && !invoices.data.length}
        emptyIcon="receipt-outline"
        emptyTitle={t("noInvoices")}
      >
        <View style={styles.block}>
          {debt > 0 ? <Text style={styles.debt}>{t("ownDebt", { amount: formatMoney(debt, currency, language) })}</Text> : null}
          <Card>
            {(invoices.data || []).map((inv, index, list) => {
              const status = statusPill(t, "invoice", invoiceStatus(inv));
              return (
                <ListRow
                  key={inv.id}
                  icon="receipt-outline"
                  tone={status.tone === "red" ? "red" : "blue"}
                  title={formatMoney(inv.amount, inv.currency, language)}
                  subtitle={[inv.number, inv.due_at && t("dueOn", { date: formatDayMonth(new Date(inv.due_at), language) })]
                    .filter(Boolean)
                    .join(" · ")}
                  right={<Pill label={status.label} tone={status.tone} />}
                  last={index === list.length - 1}
                />
              );
            })}
          </Card>
        </View>
      </QueryState>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0, gap: space[2] },
  head: { flexDirection: "row", alignItems: "center", gap: space[4] },
  name: { ...type.h2, color: c.textPrimary },
  block: { gap: space[2] },
  debt: { ...type.bodySmall, color: c.red, fontFamily: "Inter_600SemiBold" },
});
