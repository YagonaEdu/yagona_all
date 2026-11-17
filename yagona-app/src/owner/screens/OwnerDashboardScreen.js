import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { LayoutAnimation, Text, View } from "react-native";
import {
  BottomSheet,
  Card,
  DemoNote,
  IconButton,
  IconTile,
  ListRow,
  Pill,
  PrimaryButton,
  ProgressBar,
  Screen,
  SectionTitle,
} from "../../components/ui";
import { PressableScale } from "../../components/motion";
import { endOfDay, firstName, formatClock, formatLongDate, formatMoney, startOfDay } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { useOwner } from "../OwnerProvider";
import { combine, listPath, useQuery } from "../useQuery";
import {
  AnimatedNumber,
  BRAND_GRADIENT,
  BrandPattern,
  CenterSwitcher,
  ListCard,
  ListItem,
  QueryState,
  StatGrid,
  StatTile,
  statusPill,
} from "../ui";
import { radius, space, type, useStyles, useTheme } from "../../theme";

const GUIDE_KEY = "yagona.ownerGuideSeen.v1";

// What a newcomer needs to find their way around the cabinet.
const GUIDE_STEPS = [
  { icon: "grid-outline", tone: "blue", title: "ownGuide1Title", body: "ownGuide1Body" },
  { icon: "apps-outline", tone: "teal", title: "ownGuide2Title", body: "ownGuide2Body" },
  { icon: "swap-horizontal-outline", tone: "blue", title: "ownGuide3Title", body: "ownGuide3Body" },
  { icon: "refresh-outline", tone: "teal", title: "ownGuide4Title", body: "ownGuide4Body" },
];

// Every part of the cabinet, one tap away, with a line on what is inside.
// Only the logo's blue and teal, alternating, so the grid stays calm.
// Students, Schedule and Finance are bottom tabs and «Итоги дня» sits in the
// header card, so they are not repeated here.
const SECTIONS = [
  { route: "OwnerDebtors", icon: "alert-circle-outline", tone: "blue", title: "ownDebtors", hint: "ownSecDebtors" },
  { route: "OwnerGroups", icon: "layers-outline", tone: "teal", title: "ownGroupsCourses", hint: "ownSecGroups" },
  { route: "OwnerStaff", icon: "id-card-outline", tone: "blue", title: "ownStaff", hint: "ownSecStaff" },
  { route: "OwnerLeads", icon: "funnel-outline", tone: "teal", title: "ownLeads", hint: "ownSecLeads" },
  { route: "OwnerNotifications", icon: "megaphone-outline", tone: "blue", title: "ownNotifications", hint: "ownSecNotifications" },
  { route: "OwnerCenter", icon: "business-outline", tone: "teal", title: "ownCenterSettings", hint: "ownSecCenter" },
  { route: "OwnerCompose", icon: "send-outline", tone: "blue", title: "ownSendNotification", hint: "ownCtaBody" },
];

function helloKey(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "helloMorning";
  if (hour >= 12 && hour < 17) return "helloDay";
  return "helloEvening";
}

function GuideSteps() {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <View style={styles.steps}>
      {GUIDE_STEPS.map((step, index) => (
        <View key={step.title} style={styles.step}>
          <View style={styles.stepNum}>
            <Text style={styles.stepNumText}>{index + 1}</Text>
          </View>
          <View style={styles.flex}>
            <View style={styles.stepHead}>
              <Ionicons name={step.icon} size={16} style={styles.stepIcon} />
              <Text style={styles.stepTitle}>{t(step.title)}</Text>
            </View>
            <Text style={styles.stepBody}>{t(step.body)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function Hero({ data, name, now, onDay }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const newLeads = data?.leads?.by_stage?.[0]?.count ?? 0;
  const chips = [
    { value: data?.lessons_today, label: t("ownChipLessons") },
    { value: data?.active_students, label: t("ownChipStudents") },
    { value: data ? newLeads : null, label: t("ownChipLeads") },
  ];
  return (
    <View style={styles.hero}>
      <BrandPattern size={220} style={styles.pattern} />
      <Text style={styles.heroDate}>{formatLongDate(now, language)}</Text>
      <Text style={styles.heroTitle} numberOfLines={2}>
        {name ? `${t(helloKey(now))}, ${name}` : t(helloKey(now))}
      </Text>
      <View style={styles.chips}>
        {chips.map((chip, index) => (
          <View key={chip.label} style={[styles.chip, index > 0 && styles.chipDivider]}>
            {chip.value == null ? (
              <Text style={styles.chipValue}>—</Text>
            ) : (
              <AnimatedNumber value={chip.value} style={styles.chipValue} />
            )}
            <Text style={styles.chipLabel} numberOfLines={1}>
              {chip.label}
            </Text>
          </View>
        ))}
      </View>
      <PressableScale
        onPress={onDay}
        scaleTo={0.98}
        accessibilityRole="button"
        accessibilityLabel={`${t("ownDayTitle")}. ${t("ownDaySub")}`}
        style={styles.heroLink}
      >
        <Ionicons name="today-outline" size={18} color="#FFFFFF" />
        <View style={styles.flex}>
          <Text style={styles.heroLinkTitle}>{t("ownDayTitle")}</Text>
          <Text style={styles.heroLinkSub} numberOfLines={1}>
            {t("ownDaySub")}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="rgba(255,255,255,0.8)" />
      </PressableScale>
    </View>
  );
}

function AttentionRow({ item, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const body = (
    <>
      {/* The coloured edge already says what kind of item it is. */}
      <View style={[styles.attnBar, { backgroundColor: colors[item.tone] || colors.blue }]} />
      <View style={styles.flex}>
        <Text style={styles.attnTitle}>{item.title}</Text>
        {item.body ? <Text style={styles.attnBody}>{item.body}</Text> : null}
      </View>
      {item.action ? (
        <View style={styles.attnGo}>
          <Text style={styles.attnAction}>{item.action}</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.secondary} />
        </View>
      ) : null}
    </>
  );
  if (!onPress) return <Card style={styles.attn}>{body}</Card>;
  return (
    <Card onPress={onPress} accessibilityLabel={`${item.title}. ${item.body || ""}`} style={styles.attn}>
      {body}
    </Card>
  );
}

function SectionRow({ section, onPress, last }) {
  const { t } = useLanguage();
  return (
    <ListItem
      leading={<IconTile icon={section.icon} tone="gray" size={40} />}
      title={t(section.title)}
      subtitle={t(section.hint)}
      onPress={onPress}
      last={last}
    />
  );
}

export default function OwnerDashboardScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { demo, user } = useOwner();
  const now = useMemo(() => new Date(), []);
  const summary = useQuery("/dashboard/summary");
  const lessons = useQuery(
    listPath("/lessons", {
      starts_at_from: startOfDay(now).toISOString(),
      starts_at_to: endOfDay(now).toISOString(),
      ordering: "starts_at",
    }),
    { list: true },
  );
  const all = combine(summary, lessons);
  const data = summary.data;
  const money = (value) => formatMoney(value, data?.currency, language);
  const stages = data?.leads?.by_stage || [];
  const maxStage = Math.max(1, ...stages.map((stage) => stage.count));
  const todayLessons = lessons.data || [];

  // The guide shows itself once; the "?" in the header brings it back any time.
  const [guideCard, setGuideCard] = useState(false);
  const [guideSheet, setGuideSheet] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(GUIDE_KEY)
      .then((value) => setGuideCard(value !== "1"))
      .catch(() => setGuideCard(true));
  }, []);
  const closeGuide = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setGuideCard(false);
    AsyncStorage.setItem(GUIDE_KEY, "1").catch(() => {});
  };

  const current = todayLessons.find(
    (l) => l.status !== "cancelled" && new Date(l.starts_at) <= now && new Date(l.ends_at) > now,
  );
  const next = todayLessons.find((l) => l.status === "scheduled" && new Date(l.starts_at) > now);

  const attention = [];
  if (data?.overdue_invoices) {
    attention.push({
      key: "overdue",
      icon: "alert-circle-outline",
      tone: "red",
      title: t("ownAttnOverdue", { count: data.overdue_invoices }),
      body: t("ownAttnOverdueBody", { amount: money(data.overdue_total) }),
      action: t("ownAttnOpen"),
      go: () => navigation.navigate("OwnerDebtors"),
    });
  }
  if (stages[0]?.count) {
    attention.push({
      key: "leads",
      icon: "funnel-outline",
      tone: "blue",
      title: t("ownAttnLeads", { count: stages[0].count }),
      body: t("ownAttnLeadsBody"),
      action: t("ownAttnOpen"),
      go: () => navigation.navigate("OwnerLeads"),
    });
  }
  const lesson = current || next;
  if (lesson) {
    attention.push({
      key: "lesson",
      icon: "time-outline",
      tone: "teal",
      title: t(current ? "ownAttnNow" : "ownAttnNext", {
        time: formatClock(new Date(lesson.starts_at)),
        group: lesson.group_name || t("lessonFallback"),
      }),
      body: [lesson.teacher_name, lesson.room_name].filter(Boolean).join(" · "),
      action: t("ownAttnSchedule"),
      go: () => navigation.navigate("OwnerSchedule"),
    });
  }
  if (data && !data.overdue_invoices && !stages[0]?.count) {
    attention.unshift({
      key: "calm",
      icon: "checkmark-done-outline",
      tone: "teal",
      title: t("ownAttnCalm"),
      body: t("ownAttnCalmBody"),
    });
  }

  return (
    <Screen
      title={t("ownTabSummary")}
      refreshing={all.refreshing}
      onRefresh={all.refresh}
      right={
        <View style={styles.headerActions}>
          <IconButton icon="help-circle-outline" label={t("ownGuideTitle")} onPress={() => setGuideSheet(true)} />
          <IconButton
            icon="megaphone-outline"
            label={t("ownNotifications")}
            onPress={() => navigation.navigate("OwnerNotifications")}
          />
        </View>
      }
    >
      <Hero
        data={data}
        name={firstName(user?.first_name || user?.name || "")}
        now={now}
        onDay={() => navigation.navigate("OwnerDay")}
      />
      <CenterSwitcher />
      {demo ? <DemoNote /> : null}

      {guideCard ? (
        <Card style={styles.guide}>
          <View style={styles.guideHead}>
            <IconTile icon="compass-outline" tone="blue" size={44} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{t("ownGuideTitle")}</Text>
              <Text style={styles.cardSub}>{t("ownGuideLead")}</Text>
            </View>
            <IconButton icon="close" label={t("close")} onPress={closeGuide} />
          </View>
          <GuideSteps />
          <PrimaryButton title={t("ownGuideOk")} onPress={closeGuide} />
        </Card>
      ) : null}

      <SectionTitle title={t("ownAttention")} />
      <QueryState query={summary} skeletons={2} height={80}>
        <View style={styles.list}>
          {attention.map((item) => (
            <AttentionRow key={item.key} item={item} onPress={item.go} />
          ))}
        </View>
      </QueryState>

      <SectionTitle title={t("ownKeyNumbers")} />
      <QueryState query={summary} skeletons={2} height={132}>
        {data ? (
          <StatGrid>
            <StatTile
              icon="people-outline"
              tone="blue"
              label={t("ownActiveStudents")}
              value={data.active_students}
              onPress={() => navigation.navigate("OwnerStudents")}
            />
            <StatTile
              icon="calendar-outline"
              tone="teal"
              label={t("ownLessonsToday")}
              value={data.lessons_today}
              onPress={() => navigation.navigate("OwnerSchedule")}
            />
            <StatTile
              icon="alert-circle-outline"
              tone={data.overdue_invoices ? "red" : "gray"}
              label={t("ownOverdueInvoices")}
              value={data.overdue_invoices}
              hint={data.overdue_invoices ? money(data.overdue_total) : t("ownAllPaid")}
              hintTone={data.overdue_invoices ? "red" : undefined}
              onPress={() => navigation.navigate("OwnerDebtors")}
            />
            <StatTile
              icon="trending-up-outline"
              tone="teal"
              label={t("ownCollectedMonth")}
              value={Number(data.collected_this_month) || 0}
              format={money}
              onPress={() => navigation.navigate("OwnerFinance", { tab: "payments" })}
            />
          </StatGrid>
        ) : null}
      </QueryState>

      {data ? (
        <Card onPress={() => navigation.navigate("OwnerLeads")} accessibilityLabel={t("ownLeads")} style={styles.funnel}>
          <View style={styles.funnelHead}>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{t("ownLeadsFunnel")}</Text>
              <Text style={styles.cardSub}>
                {t("ownLeadsStat", { total: data.leads.total, converted: data.leads.converted })}
              </Text>
            </View>
            <Pill label={`${data.leads.conversion_rate}%`} tone="teal" dot={false} />
          </View>
          {stages.length ? (
            stages.map((stage) => (
              <View key={stage.id} style={styles.stage}>
                <View style={styles.stageHead}>
                  <Text style={styles.stageName} numberOfLines={1}>
                    {stage.name}
                  </Text>
                  <Text style={styles.stageCount}>{stage.count}</Text>
                </View>
                <ProgressBar value={stage.count / maxStage} color={colors.blue} height={6} />
              </View>
            ))
          ) : (
            <Text style={styles.cardSub}>{t("ownNoStages")}</Text>
          )}
        </Card>
      ) : null}

      <SectionTitle
        title={t("ownTodayLessons")}
        action={t("ownAllSchedule")}
        onAction={() => navigation.navigate("OwnerSchedule")}
      />
      <QueryState
        query={lessons}
        skeletons={2}
        empty={lessons.data && !todayLessons.length}
        emptyIcon="cafe-outline"
        emptyTitle={t("ownNoLessonsToday")}
      >
        <Card>
          {todayLessons.map((item, index) => {
            const live = item === current;
            const status = live ? { label: t("ownLive"), tone: "teal" } : statusPill(t, "lesson", item.status);
            return (
              <ListRow
                key={item.id}
                icon={live ? "radio-outline" : "time-outline"}
                iconTone={item.status === "cancelled" ? "red" : live ? "teal" : undefined}
                title={`${formatClock(new Date(item.starts_at))} · ${item.group_name || t("lessonFallback")}`}
                subtitle={[item.teacher_name, item.room_name].filter(Boolean).join(" · ")}
                right={<Pill label={status.label} tone={status.tone} />}
                last={index === todayLessons.length - 1}
              />
            );
          })}
        </Card>
      </QueryState>

      <SectionTitle title={t("dz_moreSections")} />
      <Text style={styles.sectionLead}>{t("dz_moreSectionsHint")}</Text>
      <ListCard>
        {SECTIONS.map((section, index) => (
          <SectionRow
            key={section.route}
            section={section}
            onPress={() => navigation.navigate(section.route)}
            last={index === SECTIONS.length - 1}
          />
        ))}
      </ListCard>

      <BottomSheet
        visible={guideSheet}
        onClose={() => setGuideSheet(false)}
        title={t("ownGuideTitle")}
        subtitle={t("ownGuideLead")}
      >
        <GuideSteps />
        <PrimaryButton title={t("ownGuideOk")} onPress={() => setGuideSheet(false)} />
      </BottomSheet>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  headerActions: { flexDirection: "row", gap: space[2] },
  hero: {
    backgroundColor: c.brandSurface,
    backgroundImage: BRAND_GRADIENT,
    borderRadius: radius.xxl,
    padding: space[5],
    gap: space[1],
    overflow: "hidden",
  },
  pattern: { position: "absolute", right: -60, top: -50 },
  heroDate: { ...type.caption, color: "rgba(255,255,255,0.7)" },
  heroTitle: { ...type.h2, fontSize: 22, lineHeight: 28, color: "#FFFFFF", marginTop: space[1] },
  heroBody: { ...type.bodySmall, color: "rgba(255,255,255,0.8)" },
  chips: {
    flexDirection: "row",
    marginTop: space[4],
    paddingTop: space[4],
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.14)",
  },
  chip: { flex: 1, gap: 2 },
  chipDivider: { paddingLeft: space[3], borderLeftWidth: 1, borderLeftColor: "rgba(255,255,255,0.14)" },
  chipValue: { ...type.h2, color: "#FFFFFF", fontVariant: ["tabular-nums"] },
  chipLabel: { ...type.caption, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.7)" },
  heroLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    marginTop: space[4],
    paddingHorizontal: space[3],
    paddingVertical: space[3],
    borderRadius: radius.l,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  heroLinkTitle: { ...type.bodySmall, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  heroLinkSub: { ...type.caption, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.7)" },
  guide: { gap: space[4], borderWidth: 1, borderColor: c.border },
  guideHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  steps: { gap: space[4] },
  step: { flexDirection: "row", gap: space[3], alignItems: "flex-start" },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { fontSize: 13, fontFamily: "Inter_700Bold", color: c.teal },
  stepHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  stepIcon: { color: c.textSecondary },
  stepTitle: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  stepBody: { ...type.bodySmall, color: c.textSecondary, marginTop: 2 },
  list: { gap: space[3] },
  attn: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 72, paddingLeft: space[5], overflow: "hidden" },
  attnBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  attnTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  attnBody: { ...type.bodySmall, color: c.textSecondary },
  attnGo: { flexDirection: "row", alignItems: "center", gap: 2 },
  attnAction: { ...type.caption, fontFamily: "Inter_600SemiBold", color: c.secondary },
  sectionLead: { ...type.bodySmall, color: c.textSecondary, marginTop: -space[2] },
  funnel: { gap: space[3] },
  funnelHead: { flexDirection: "row", alignItems: "center", gap: space[3] },
  cardTitle: { ...type.h3, color: c.textPrimary },
  cardSub: { ...type.bodySmall, color: c.textSecondary },
  stage: { gap: 6 },
  stageHead: { flexDirection: "row", justifyContent: "space-between", gap: space[2] },
  stageName: { ...type.bodySmall, flex: 1, color: c.textPrimary, fontFamily: "Inter_500Medium" },
  stageCount: { ...type.bodySmall, color: c.textPrimary, fontFamily: "Inter_700Bold" },
});
