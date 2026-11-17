// 7.4 «Отчёт родителям» (Figma): a monthly report for each student, built from
// the cabinet's own data. The server has no messages to parents, so the
// teacher sends each report through the phone's share sheet (Telegram, SMS…).
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Share, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Card, Chips, EmptyState, IconButton } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { FadeIn } from "../../components/motion";
import { formatMonthYear } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { Caption, StackHeader } from "../components";
import { attendancePct, scorePct } from "../data";
import { useTeacher } from "../TeacherProvider";
import { COLUMN } from "../../layout";

const PARTS = ["grades", "topics", "comment", "rank"];

function monthStart(offset = 0) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
}

function inMonth(iso, month) {
  if (!iso) return false;
  const d = new Date(iso);
  return d >= month && d < new Date(month.getFullYear(), month.getMonth() + 1, 1);
}

// One student's month: attendance, average score and its change, homework, best and weakest work.
export function studentMonth(view, group, student, month) {
  const prev = new Date(month.getFullYear(), month.getMonth() - 1, 1);
  const marks = view.marksOf(student).filter((m) => m.group === group && inMonth(m.lesson_starts_at, month));
  const homeworks = view.homeworks.filter((h) => h.group === group && h.is_published);
  const ids = new Set(homeworks.map((h) => h.id));
  const mine = view.graded.filter((s) => s.student === student && ids.has(s.homework) && s.score != null && s.max_score);
  const now = mine.filter((s) => inMonth(s.graded_at, month));
  const before = mine.filter((s) => inMonth(s.graded_at, prev));
  const due = homeworks.filter((h) => inMonth(h.due_at || h.published_at || h.created_at, month));
  const done = due.filter((h) => mine.some((s) => s.homework === h.id)).length;
  const ranked = [...now].sort((a, b) => b.score / b.max_score - a.score / a.max_score);
  const avg = scorePct(now);
  const last = scorePct(before);
  return {
    pct: attendancePct(marks),
    late: marks.filter((m) => m.status === "late").length,
    avg,
    delta: avg != null && last != null ? avg - last : null,
    done,
    due: due.length,
    strong: ranked.length > 1 ? ranked[0].homework_title : null,
    weak: ranked.length > 1 && ranked[ranked.length - 1].score / ranked[ranked.length - 1].max_score < 0.8 ? ranked[ranked.length - 1].homework_title : null,
  };
}

export default function ParentReportScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const toast = useToast();
  const { view } = useTeacher();
  const [group, setGroup] = useState(route.params?.group || view?.groups[0]?.id || null);
  const [offset, setOffset] = useState(0);
  const [index, setIndex] = useState(0);
  const [parts, setParts] = useState({ grades: true, topics: true, comment: true, rank: false });
  const [comments, setComments] = useState({});
  const [sent, setSent] = useState({});

  const month = monthStart(offset);
  // "за ноябрь 2026": the month reads in lower case inside the sentence.
  const monthName = language === "en" ? formatMonthYear(month, language) : formatMonthYear(month, language).toLowerCase();
  const students = view && group ? view.roster(group) : [];
  const student = students[Math.min(index, students.length - 1)];

  const rows = useMemo(() => {
    if (!view || !group) return {};
    return Object.fromEntries(view.roster(group).map((s) => [s.id, studentMonth(view, group, s.id, month)]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, group, offset]);
  const rankOf = (id) => {
    const order = students.filter((s) => rows[s.id]?.avg != null).sort((a, b) => rows[b.id].avg - rows[a.id].avg);
    const i = order.findIndex((s) => s.id === id);
    return i < 0 ? null : { place: i + 1, of: order.length };
  };

  const r = student ? rows[student.id] : null;
  const comment = student ? comments[student.id] ?? "" : "";
  const rank = student ? rankOf(student.id) : null;

  const lines = r
    ? [
        parts.grades
          ? [t("t_rpAttendance"), r.pct == null ? "—" : `${r.pct}%${r.late ? ` · ${t("t_rpLates", { count: r.late })}` : ""}`, r.pct != null && r.pct >= 85 ? "teal" : null]
          : null,
        parts.grades
          ? [t("t_rpAvg"), r.avg == null ? "—" : `${r.avg}%${r.delta ? ` · ${r.delta > 0 ? "+" : ""}${r.delta}` : ""}`, r.delta > 0 ? "teal" : null]
          : null,
        parts.grades ? [t("t_rpHomework"), t("t_rpDoneOf", { n: r.done, total: r.due })] : null,
        parts.topics && r.strong ? [t("t_rpStrong"), r.strong] : null,
        parts.topics && r.weak ? [t("t_rpWeak"), r.weak, "amber"] : null,
        parts.rank && rank ? [t("t_rpRank"), t("t_rpPlace", { n: rank.place, total: rank.of })] : null,
      ].filter(Boolean)
    : [];

  const message = () =>
    [
      t("t_rpHeader", { month: monthName }),
      student.full_name,
      "",
      ...lines.map(([label, value]) => `${label}: ${value}`),
      parts.comment && comment.trim() ? `\n${t("t_rpComment")}: ${comment.trim()}` : null,
      `\n${view.me?.name || ""} · Yagona`,
    ]
      .filter((x) => x != null)
      .join("\n");

  const send = async () => {
    try {
      const result = await Share.share({ message: message() });
      if (result?.action !== Share.dismissedAction) {
        setSent((prev) => ({ ...prev, [student.id]: true }));
        if (index < students.length - 1) setIndex(index + 1);
      }
    } catch {
      toast(t("t_saveFailed"), "error");
    }
  };

  const groupOptions = (view?.groups || []).map((g) => ({ value: g.id, label: g.name }));
  const monthOptions = [
    { value: 0, label: formatMonthYear(monthStart(0), language) },
    { value: -1, label: formatMonthYear(monthStart(-1), language) },
  ];
  const sentCount = students.filter((s) => sent[s.id]).length;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StackHeader title={t("t_parentReport")} sub={t("t_rpSub")} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {groupOptions.length > 1 ? (
          <Chips
            options={groupOptions}
            value={group}
            onChange={(g) => {
              setGroup(g);
              setIndex(0);
            }}
          />
        ) : null}
        <Chips options={monthOptions} value={offset} onChange={setOffset} />

        {!student ? <EmptyState icon="people-outline" title={t("t_noStudents")} /> : null}
        {student && r ? (
          <>
            <View style={styles.previewHead}>
              <Caption title={t("t_rpPreview", { n: index + 1, total: students.length })} />
              <View style={styles.arrows}>
                <IconButton icon="chevron-back" label={t("t_rpPrev")} onPress={() => setIndex(Math.max(0, index - 1))} />
                <IconButton icon="chevron-forward" label={t("t_rpNext")} onPress={() => setIndex(Math.min(students.length - 1, index + 1))} />
              </View>
            </View>

            <FadeIn key={`${student.id}-${offset}`}>
              <Card style={styles.report}>
                <View style={styles.reportTop}>
                  <View style={styles.logo}>
                    <Ionicons name="school" size={18} color="#FFFFFF" />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.reportTitle}>{t("t_rpHeader", { month: monthName })}</Text>
                    <Text style={styles.sub} numberOfLines={1}>
                      {t("t_rpFor", { name: student.full_name })}
                    </Text>
                  </View>
                  {sent[student.id] ? <Ionicons name="checkmark-circle" size={22} color={colors.teal} /> : null}
                </View>
                {lines.map(([label, value, tone]) => (
                  <View key={label} style={styles.kv}>
                    <Text style={styles.k}>{label}</Text>
                    <Text style={[styles.v, tone && { color: colors[tone] }]} numberOfLines={1}>
                      {value}
                    </Text>
                  </View>
                ))}
                {parts.comment ? (
                  <View style={styles.commentBox}>
                    <Text style={styles.commentLabel}>{t("t_rpComment")}</Text>
                    <TextInput
                      value={comment}
                      onChangeText={(text) => setComments((prev) => ({ ...prev, [student.id]: text }))}
                      placeholder={t("t_rpCommentPlaceholder")}
                      placeholderTextColor={colors.textMuted}
                      multiline
                      style={styles.commentInput}
                    />
                  </View>
                ) : null}
              </Card>
            </FadeIn>

            <Card style={styles.checks}>
              {PARTS.map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setParts((prev) => ({ ...prev, [p]: !prev[p] }))}
                  style={styles.check}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: parts[p] }}
                >
                  <View style={[styles.box, parts[p] && styles.boxOn]}>{parts[p] ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}</View>
                  <Text style={styles.checkText}>{t(`t_rpPart_${p}`)}</Text>
                </Pressable>
              ))}
            </Card>
            <Text style={styles.sub}>{t("t_rpShareHint")}</Text>
          </>
        ) : null}
      </ScrollView>
      {student && r ? (
        <View style={styles.footer}>
          <PrimaryButton tone="teal" icon="share-outline" title={t("t_rpSend", { name: student.full_name.split(" ")[0] })} onPress={send} />
          {sentCount ? <Text style={[styles.sub, styles.center]}>{t("t_rpSentOf", { n: sentCount, total: students.length })}</Text> : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: { ...COLUMN, paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[6], gap: space[3] },
  sub: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
  center: { textAlign: "center" },
  previewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  arrows: { flexDirection: "row", gap: space[1] },
  report: { gap: space[2] },
  reportTop: { flexDirection: "row", alignItems: "center", gap: space[3], paddingBottom: space[2], borderBottomWidth: 1, borderBottomColor: c.border },
  logo: { width: 36, height: 36, borderRadius: 10, backgroundColor: c.navy, alignItems: "center", justifyContent: "center" },
  reportTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  kv: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3], paddingVertical: 2 },
  k: { ...type.bodySmall, color: c.textSecondary },
  v: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: c.textPrimary, flexShrink: 1, textAlign: "right" },
  commentBox: { backgroundColor: c.softGray, borderRadius: radius.m, padding: space[3], gap: 4, marginTop: space[1] },
  commentLabel: { ...type.caption, fontFamily: "Inter_700Bold", color: c.textSecondary },
  commentInput: { ...type.bodySmall, color: c.textPrimary, minHeight: 44, padding: 0, textAlignVertical: "top" },
  checks: { gap: space[1], paddingVertical: space[2] },
  check: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[2] },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: c.teal, borderColor: c.teal },
  checkText: { ...type.body, color: c.textPrimary },
  footer: { paddingHorizontal: space[5], paddingVertical: space[3], gap: space[1] },
});
