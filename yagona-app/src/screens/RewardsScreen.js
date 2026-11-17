import { Ionicons } from "@expo/vector-icons";
import { Alert, Pressable, Text, View } from "react-native";
import { Card, DemoNote, EmptyState, IconTile, Screen } from "../components/ui";
import { MascotTip } from "../components/Mascot";
import { Confetti, CountUp, Float } from "../components/motion";
import { glow, gradients } from "../gradients";
import { useState } from "react";
import { useToast } from "../components/Toast";
import { DEMO_REWARDS } from "../data/demo";
import { MISSION_STARS, useStudy } from "../data/StudyProvider";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Figma 5.6 «Магазин наград»: stars are swapped for prizes chosen by the center.
export default function RewardsScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { stars, spendStars, demo, rewards } = useStudy();
  const prizes = rewards || DEMO_REWARDS;
  const toast = useToast();
  const [party, setParty] = useState(0);
  const goal = prizes.find((item) => item.price > stars);

  function redeem(item) {
    Alert.alert(t("redeemTitle", { title: item.title }), t("redeemBody", { count: item.price }), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("redeem"),
        onPress: () => {
          if (spendStars(item.price)) {
            toast(t("redeemDone"));
            setParty((n) => n + 1);
          }
        },
      },
    ]);
  }

  return (
    <Screen title={t("rewardsTitle")} onBack={navigation.goBack}>
      {demo ? <DemoNote /> : null}
      <View style={styles.hero}>
        <Text style={styles.kicker}>{t("yourStars")}</Text>
        <View style={styles.heroRow}>
          <Float distance={4}>
            <Ionicons name="star" size={34} color="#F5C542" />
          </Float>
          <CountUp value={stars} style={styles.heroValue} />
        </View>
        <Text style={styles.heroBody}>{t(demo ? "starsLead" : "starsLeadReal")}</Text>
      </View>

      <MascotTip title={t("mascotName")} text={t(demo ? "tipRewards" : "tipRewardsReal")} size={56} />

      {!prizes.length ? <EmptyState icon="gift-outline" title={t("noRewards")} body={t("noRewardsHint")} /> : null}
      <Card style={prizes.length ? styles.list : { display: "none" }}>
        {prizes.map((item, index) => {
          const affordable = stars >= item.price;
          return (
            <Pressable
              key={item.id}
              onPress={affordable ? () => redeem(item) : undefined}
              disabled={!affordable}
              accessibilityRole="button"
              accessibilityLabel={item.title}
              style={({ pressed }) => [
                styles.row,
                index < prizes.length - 1 && styles.rowBorder,
                pressed && styles.pressed,
              ]}
            >
              <IconTile icon={item.icon} tone={item.tone} vivid={affordable} />
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{item.title}</Text>
                <Text style={styles.rowSub}>{item.sub}</Text>
              </View>
              <View style={[styles.price, { backgroundColor: affordable ? colors.softTeal : colors.softGray }]}>
                <Ionicons name="star-outline" size={14} color={affordable ? colors.teal : colors.textMuted} />
                <Text style={[styles.priceText, { color: affordable ? colors.teal : colors.textMuted }]}>{item.price}</Text>
              </View>
            </Pressable>
          );
        })}
      </Card>

      {goal ? (
        <Text style={styles.note}>
          {t("starsToGo", {
            count: goal.price - stars,
            title: goal.title,
            missions: Math.max(1, Math.ceil((goal.price - stars) / (MISSION_STARS + 15))),
          })}
        </Text>
      ) : null}
      {party ? <Confetti key={party} trigger={party} /> : null}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  hero: {
    backgroundColor: c.brandSurface,
    backgroundImage: gradients.night,
    borderRadius: radius.xxl,
    padding: space[5],
    gap: space[2],
    boxShadow: glow("#7357D9", 0.45),
  },
  kicker: { fontSize: 12, letterSpacing: 1.2, fontFamily: "Inter_700Bold", color: "rgba(255,255,255,0.7)" },
  heroRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  heroValue: { ...type.display, color: c.onPrimary },
  heroBody: { ...type.bodySmall, color: "rgba(255,255,255,0.85)" },
  list: { paddingVertical: space[1] },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3] },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  rowSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  price: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  priceText: { fontSize: 14, fontFamily: "Inter_700Bold" },
  note: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary, textAlign: "center" },
});
