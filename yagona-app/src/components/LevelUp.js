// «Новый уровень!» — shown over any screen when the student's XP crosses a
// level threshold.
import { Modal, Text, View } from "react-native";
import { useStudy } from "../data/StudyProvider";
import { gradients } from "../gradients";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles } from "../theme";
import { Mascot } from "./Mascot";
import { Confetti, FadeIn, PopIn } from "./motion";
import { PrimaryButton } from "./ui";

export default function LevelUp() {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { levelUp, dismissLevelUp } = useStudy();
  if (!levelUp) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismissLevelUp}>
      <View style={styles.backdrop}>
        <PopIn style={styles.card}>
          <Text style={styles.kicker}>{t("levelUpTitle")}</Text>
          <Mascot size={110} mood="cheer" />
          <PopIn delay={250} style={styles.badge}>
            <Text style={styles.badgeNum}>{levelUp.level}</Text>
          </PopIn>
          <FadeIn delay={400} style={styles.texts}>
            <Text style={styles.name}>{t(levelUp.nameKey)}</Text>
            <Text style={styles.body}>{t("levelUpBody", { count: levelUp.toNext })}</Text>
          </FadeIn>
          <View style={styles.button}>
            <PrimaryButton title={t("levelUpOk")} tone="light" onPress={dismissLevelUp} />
          </View>
        </PopIn>
        <Confetti count={48} />
      </View>
    </Modal>
  );
}

const makeStyles = (c) => ({
  backdrop: { flex: 1, backgroundColor: c.overlay, alignItems: "center", justifyContent: "center", padding: space[5] },
  card: {
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
    gap: space[3],
    padding: space[6],
    borderRadius: 28,
    backgroundColor: "#14275E",
    backgroundImage: gradients.night,
    boxShadow: "0px 20px 40px -10px rgba(115, 87, 217, 0.55)",
  },
  kicker: { fontSize: 13, letterSpacing: 1.4, fontFamily: "Inter_700Bold", color: "#F5C542", textTransform: "uppercase" },
  badge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
    backgroundImage: gradients.warm,
    backgroundColor: "#E8920C",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    marginTop: -space[6],
  },
  badgeNum: { fontSize: 28, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  texts: { alignItems: "center", gap: 4 },
  name: { ...type.h1, color: "#FFFFFF", textAlign: "center" },
  body: { ...type.bodySmall, color: "rgba(255,255,255,0.8)", textAlign: "center" },
  button: { alignSelf: "stretch", marginTop: space[2], borderRadius: radius.l },
});
