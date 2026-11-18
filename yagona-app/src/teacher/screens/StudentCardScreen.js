// 4.5 «Карточка ученика» (Figma): attendance, average score and homework of
// one student, the last 12 lessons as squares, grades, and a call to the parent.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../../api";
import { Avatar, Card, EmptyState, IconButton, Pill, Skeleton } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { CountText, FadeIn, PopIn, PressableScale, Stagger } from "../../components/motion";
import { formatDayMonth, formatMoney, telUrl } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, statusColor } from "../components";
import { attendancePct, getAll, scorePct } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

const HANDED = ["submitted", "late", "graded", "returned"];

export default function StudentCardScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view, refreshing, refresh } = useTeacher();
  const id = route.params?.id;
  const student = view?.studentsById[id];
  const [works, setWorks] = useState(null);
  const [guardian, setGuardian] = useState(undefined);
  const [invoices, setInvoices] = useState(undefined);
  const [selfTests, setSelfTests] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getAll(`/homework-submissions?student=${id}`)
      .then((rows) => !cancelled && setWorks(rows))
      .catch(() => !cancelled && setWorks([]));
    // The parent's phone: the primary guardian first.
    getAll(`/student-guardians?student=${id}`)
      .then(async (links) => {
        const link = links.find((l) => l.is_primary) || links[0];
        const g = link ? await api.get(`/guardians/${link.guardian}`) : null;
        if (!cancelled) setGuardian(g);
      })
      .catch(() => !cancelled && setGuardian(null));
    // Self-tests the student took on their own (the teacher sees their scores).
    api
      .get(`/self-tests?student=${id}&page_size=20`)
      .then((data) => !cancelled && setSelfTests(data?.results || []))
      .catch(() => !cancelled && setSelfTests([]));
    // Invoices of the teacher's own students (the server allows reading them).
    getAll(`/invoices?student=${id}`)
      .then((rows) => !cancelled && setInvoices(rows))
      .catch(() => !cancelled && setInvoices(null));
    return () => {
      cancelled = true;
    };
  }, [id, reload]);

  const marks = view ? view.marksOf(id) : [];
  const groups = (view?.groups || []).filter((g) => view.roster(g.id).some((s) => s.id === id));
  const groupIds = new Set(groups.map((g) => g.id));
  const homeworks = (view?.homeworks || []).filter((h) => h.is_published && groupIds.has(h.group));
  const last = marks.slice(0, 12).reverse();
  const pct = attendancePct(marks);
  const graded = useMemo(() => (works || []).filter((w) => w.status === "graded"), [works]);
  const avg = scorePct(graded);
  const handed = (works || []).filter((w) => HANDED.includes(w.status) && homeworks.some((h) => h.id === w.homework)).length;

  const callParent = () => {
    if (!guardian?.phone) {
      toast(t("t_noParentPhone"), "info");
      return;
    }
    Linking.openURL(telUrl(guardian.phone)).catch(() => toast(guardian.phone, "info"));
  };

  const name = student?.full_name || "";

  const open = (invoices || []).filter((i) => ["issued", "partially_paid", "overdue"].includes(i.status) && Number(i.balance) > 0);
  const debt = open.reduce((sum, i) => sum + Number(i.balance), 0);
  const overdue = open.some((i) => i.status === "overdue" || (i.due_at && new Date(i.due_at) < new Date()));
  const nextDue = open.map((i) => i.due_at).filter(Boolean).sort()[0];
  const currency = open[0]?.currency || invoices?.[0]?.currency || "UZS";

  const onRefresh = () => {
    refresh();
    setReload((n) => n + 1);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <IconButton icon="chevron-back" onPress={() => navigation.goBack()} label={t("back")} />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textPrimary} />}
      >
        <FadeIn style={styles.hero}>
          <View style={styles.heroTop}>
            <Avatar name={name} size={56} />
            <View style={styles.flex}>
              <Text style={styles.heroName} numberOfLines={2}>
                {name}
              </Text>
              <Text style={styles.heroSub} numberOfLines={1}>
                {groups.map((g) => g.name).join(" · ") || "—"}
              </Text>
            </View>
          </View>
          <View style={styles.heroActions}>
            <PressableScale
              onPress={callParent}
              style={[styles.heroBtn, !guardian?.phone && styles.heroBtnOff]}
              accessibilityRole="button"
              disabled={guardian === undefined}
            >
              <Ionicons name="call-outline" size={18} color="#FFFFFF" />
              <Text style={styles.heroBtnText}>{t("t_toParent")}</Text>
            </PressableScale>
            <PressableScale
              onPress={() => navigation.navigate("Announcement", { student: id, studentName: name })}
              style={[styles.heroBtn, styles.heroBtnMain]}
              accessibilityRole="button"
            >
              <Ionicons name="chatbubble-outline" size={18} color="#FFFFFF" />
              <Text style={styles.heroBtnText}>{t("t_write")}</Text>
            </PressableScale>
          </View>
          {guardian ? (
            <Text style={styles.heroParent} numberOfLines={1}>
              {`${guardian.full_name} · ${guardian.phone || "—"}`}
            </Text>
          ) : null}
        </FadeIn>

        <Stagger gap={space[3]}>
          <View style={styles.tiles}>
            <Tile value={pct} suffix="%" label={t("t_attendanceLower")} color={pct != null && pct < 60 ? colors.red : colors.teal} />
            <Tile value={works ? avg : "…"} suffix="%" label={t("t_avgScore")} color={colors.textPrimary} />
            <Tile value={works ? handed : "…"} suffix={`/${homeworks.length}`} label={t("t_homeworkShort")} color={colors.blue} />
          </View>

          {invoices && invoices.length ? (
            <Card style={[styles.pay, debt > 0 && (overdue ? styles.payRed : styles.payAmber)]}>
              <Ionicons
                name={debt > 0 ? "wallet-outline" : "checkmark-circle-outline"}
                size={22}
                color={debt > 0 ? (overdue ? colors.red : colors.amber) : colors.teal}
              />
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{debt > 0 ? t("t_debtIs", { sum: formatMoney(debt, currency, language) }) : t("t_noDebt")}</Text>
                <Text style={styles.sub}>
                  {debt > 0
                    ? overdue
                      ? t("t_debtOverdue")
                      : nextDue
                        ? t("t_debtDue", { date: formatDayMonth(new Date(nextDue), language) })
                        : t("t_debtOpen", { count: open.length })
                    : t("t_debtPaidAll")}
                </Text>
              </View>
            </Card>
          ) : null}

          <Card style={styles.gap}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{t("t_lastLessons")}</Text>
              <Text style={styles.sub}>{t("t_visits", { n: marks.filter((m) => m.status !== "absent").length, total: marks.length })}</Text>
            </View>
            {last.length ? (
              <View style={styles.squares}>
                {last.map((m, i) => (
                  <PopIn key={m.id} delay={250 + i * 45}>
                    <View style={[styles.square, { backgroundColor: statusColor(colors, m.status) }]} accessibilityLabel={t(`t_st_${m.status}`)} />
                  </PopIn>
                ))}
              </View>
            ) : (
              <Text style={styles.sub}>{t("t_noMarksYet")}</Text>
            )}
            <View style={styles.legend}>
              {["present", "late", "excused", "absent"].map((s) => (
                <View key={s} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: statusColor(colors, s) }]} />
                  <Text style={styles.sub}>{t(`t_st_${s}`)}</Text>
                </View>
              ))}
            </View>
          </Card>

          <Caption title={t("t_grades")} />
          {!works ? <Skeleton height={100} /> : null}
          {works && !graded.length ? <EmptyState icon="ribbon-outline" title={t("t_noGrades")} /> : null}
          {graded.length ? (
            <Card style={styles.list}>
              {graded.map((w, i) => {
                const p = w.max_score ? w.score / w.max_score : null;
                const tone = p == null ? "gray" : p >= 0.8 ? "teal" : p >= 0.6 ? "amber" : "red";
                return (
                  <Pressable
                    key={w.id}
                    onPress={() => navigation.navigate("Grade", { id: w.id })}
                    style={[styles.row, i < graded.length - 1 && styles.rowLine]}
                    accessibilityRole="button"
                  >
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {w.homework_title}
                      </Text>
                      <Text style={styles.sub}>{w.graded_at ? formatDayMonth(new Date(w.graded_at), language) : ""}</Text>
                    </View>
                    <Pill label={w.max_score ? `${w.score ?? "—"}/${w.max_score}` : t("t_accepted")} tone={tone} dot={false} />
                  </Pressable>
                );
              })}
            </Card>
          ) : null}

          <Caption title={t("t_selfTests")} />
          {!selfTests ? <Skeleton height={80} /> : null}
          {selfTests && !selfTests.length ? <EmptyState icon="sparkles-outline" title={t("t_noSelfTests")} /> : null}
          {selfTests?.length ? (
            <Card style={styles.list}>
              {selfTests.map((s, i) => {
                const done = s.status === "finished";
                const p = s.score_percent ?? 0;
                const tone = !done ? "gray" : p >= 80 ? "teal" : p >= 60 ? "amber" : "red";
                return (
                  <View key={s.id} style={[styles.row, i < selfTests.length - 1 && styles.rowLine]}>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {s.source_title}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {[t(`t_stKind_${s.kind}`), formatDayMonth(new Date(s.created_at), language)].join(" · ")}
                      </Text>
                    </View>
                    <Pill
                      label={done ? `${p}%` : t("t_selfTestOpen", { answered: s.answered_count ?? 0, total: s.total })}
                      tone={tone}
                      dot={false}
                    />
                  </View>
                );
              })}
            </Card>
          ) : null}
        </Stagger>
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ value, suffix, label, color }) {
  const styles = useStyles(makeStyles);
  return (
    <Card style={styles.tile}>
      <CountText value={value} suffix={suffix} style={[styles.tileValue, { color }]} numberOfLines={1} />
      <Text style={styles.sub} numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  header: { paddingHorizontal: space[5], paddingVertical: space[2] },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingBottom: space[12], gap: space[3] },
  hero: { backgroundColor: c.navy, borderRadius: radius.xl, padding: space[5], gap: space[4] },
  heroTop: { flexDirection: "row", alignItems: "center", gap: space[3] },
  heroName: { ...type.h2, color: "#FFFFFF" },
  heroSub: { ...type.bodySmall, color: "rgba(255,255,255,0.75)" },
  heroActions: { flexDirection: "row", gap: space[2] },
  heroBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: space[3],
    borderRadius: radius.m,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  heroBtnMain: { backgroundColor: c.teal },
  heroBtnOff: { opacity: 0.5 },
  heroBtnText: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  heroParent: { ...type.caption, color: "rgba(255,255,255,0.6)", textAlign: "center", marginTop: -space[2] },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: { flex: 1, padding: space[3], gap: 2 },
  tileValue: { ...type.h2 },
  gap: { gap: space[3] },
  pay: { flexDirection: "row", alignItems: "center", gap: space[3] },
  payAmber: { backgroundColor: c.softAmber, borderColor: c.softAmber },
  payRed: { backgroundColor: c.softRed, borderColor: c.softRed },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  squares: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  square: { width: 22, height: 22, borderRadius: 6 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  list: { padding: 0, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4] },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
});
