import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";
import { api } from "../../api";
import { Pill, Screen } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { formatMoney } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openLink } from "../../openLink";
import { formatUzPhone } from "../../phone";
import { combine, listPath, useQuery } from "../useQuery";
import { CallButton, ListCard, ListItem, QueryState, SoftAvatar, StatGrid, StatTile, errorText, invoiceStatus } from "../ui";
import { space, useStyles, useTheme } from "../../theme";

const DAY_MS = 24 * 60 * 60 * 1000;

// Overdue invoices grouped by student, the biggest debt first.
function groupDebts(invoices, now) {
  const byStudent = new Map();
  invoices
    .filter((inv) => invoiceStatus(inv, now) === "overdue" && Number(inv.balance) > 0)
    .forEach((inv) => {
      const key = String(inv.student);
      const row = byStudent.get(key) || { student: inv.student, total: 0, count: 0, oldest: null, currency: inv.currency };
      row.total += Number(inv.balance) || 0;
      row.count += 1;
      const due = new Date(inv.due_at);
      if (!row.oldest || due < row.oldest) row.oldest = due;
      byStudent.set(key, row);
    });
  return [...byStudent.values()]
    .map((row) => ({ ...row, days: Math.max(1, Math.floor((now - row.oldest) / DAY_MS)) }))
    .sort((a, b) => b.total - a.total);
}

function RemindButton({ state, label, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const done = state === "sent";
  return (
    <Pressable
      onPress={onPress}
      disabled={Boolean(state)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(state), busy: state === "sending" }}
      style={({ pressed }) => [styles.remind, done && styles.remindDone, pressed && styles.pressed]}
    >
      {state === "sending" ? (
        <ActivityIndicator color={colors.blue} size="small" />
      ) : (
        <Ionicons name={done ? "checkmark" : "notifications-outline"} size={18} color={done ? colors.teal : colors.secondary} />
      )}
    </Pressable>
  );
}

// Who owes money, how much and for how long — with a call and a one-tap
// payment reminder in the app.
export default function OwnerDebtorsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const toast = useToast();
  const invoices = useQuery(listPath("/invoices", { ordering: "due_at" }), { list: true });
  const students = useQuery(listPath("/students"), { list: true });
  const all = combine(invoices, students);
  // student id → "sending" | "sent": one reminder per visit is enough.
  const [reminders, setReminders] = useState({});

  const now = new Date();
  const studentById = new Map((students.data || []).map((s) => [String(s.id), s]));
  const debts = groupDebts(invoices.data || [], now);
  const totalDebt = debts.reduce((sum, row) => sum + row.total, 0);
  const currency = debts[0]?.currency || "UZS";
  const money = (value, cur = currency) => formatMoney(value, cur, language);

  async function send(row) {
    const id = String(row.student);
    setReminders((prev) => ({ ...prev, [id]: "sending" }));
    try {
      await api.post("/notifications/send", {
        title: t("ownRemindTitle"),
        message: t("ownRemindBody", { amount: money(row.total, row.currency) }),
        category: "payment",
        priority: "important",
        recipient_type: "student",
        student_ids: [row.student],
        send_push: true,
      });
      setReminders((prev) => ({ ...prev, [id]: "sent" }));
      toast(t("ownRemindSent"));
    } catch (error) {
      setReminders((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      // The usual 400 here: the student has no app login yet — a call works instead.
      toast(error?.status === 400 ? t("ownNoAppLogin") : errorText(t, error).body, "error");
    }
  }

  function remind(row) {
    const student = studentById.get(String(row.student));
    Alert.alert(
      t("ownRemindTitle"),
      t("ownRemindConfirm", { name: student?.full_name || t("ownStudent"), amount: money(row.total, row.currency) }),
      [
        { text: t("ownCancel"), style: "cancel" },
        { text: t("ownSend"), onPress: () => send(row) },
      ],
    );
  }

  return (
    <Screen title={t("ownDebtors")} onBack={navigation.goBack} refreshing={all.refreshing} onRefresh={all.refresh}>
      <QueryState query={invoices} skeletons={1} height={132}>
        <StatGrid>
          <StatTile
            icon="alert-circle-outline"
            tone={debts.length ? "red" : "gray"}
            label={t("ownDebtTotal")}
            value={totalDebt}
            format={(n) => money(n)}
          />
          <StatTile
            icon="people-outline"
            tone="blue"
            label={t("ownDebtors")}
            value={debts.length}
            hint={t("ownDebtorsCount", { count: debts.length })}
          />
        </StatGrid>
      </QueryState>
      <QueryState
        query={all}
        skeletons={4}
        empty={!debts.length}
        emptyIcon="checkmark-done-outline"
        emptyTitle={t("ownNoDebtors")}
        emptyBody={t("ownNoDebtorsHint")}
      >
        <ListCard caption={t("ownDebtorsHint")}>
          {debts.map((row, index) => {
            const student = studentById.get(String(row.student));
            const name = student?.full_name || t("ownStudent");
            return (
              <ListItem
                key={String(row.student)}
                leading={<SoftAvatar name={name} tone="gray" />}
                title={name}
                subtitle={student?.phone ? formatUzPhone(student.phone) : t("ownNoContacts")}
                meta={
                  <>
                    <Pill label={money(row.total, row.currency)} tone="red" dot={false} />
                    <Pill label={t("ownDaysOverdue", { count: row.days })} tone="gray" dot={false} />
                  </>
                }
                trailing={
                  <View style={styles.actions}>
                    <RemindButton
                      state={reminders[String(row.student)]}
                      label={`${t("ownRemind")} ${name}`}
                      onPress={() => remind(row)}
                    />
                    {student?.phone ? (
                      <CallButton
                        label={`${t("ownCall")} ${name}`}
                        onPress={() => openLink(`tel:+${String(student.phone).replace(/\D/g, "")}`)}
                      />
                    ) : null}
                  </View>
                }
                onPress={student ? () => navigation.navigate("OwnerStudent", { student }) : undefined}
                last={index === debts.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>
    </Screen>
  );
}

const makeStyles = (c) => ({
  actions: { flexDirection: "row", gap: space[2] },
  remind: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  remindDone: { borderColor: c.teal, backgroundColor: c.softTeal },
  pressed: { opacity: 0.75 },
});
