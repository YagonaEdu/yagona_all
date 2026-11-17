// Figma 227:3 / 227:43 «Знакомство»: three slides shown once, on first launch,
// so a new student knows what the app is for before signing in.
import { useRef, useState } from "react";
import { Animated, Pressable, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { IconTile, PrimaryButton } from "../components/ui";
import { Float, motionOff } from "../components/motion";
import { useLanguage } from "../i18n/LanguageContext";
import { gradients } from "../gradients";
import { radius, space, type, useStyles } from "../theme";
import { gutterFor, MAX_FORM } from "../layout";

const SLIDES = [
  { n: 1, a: { icon: "calendar-clear-outline", tone: "blue" }, b: { icon: "hand-left-outline", tone: "amber" } },
  { n: 2, a: { icon: "time-outline", tone: "blue" }, b: { icon: "checkbox-outline", tone: "amber" } },
  { n: 3, a: { icon: "wallet-outline", tone: "blue" }, b: { icon: "trending-up-outline", tone: "teal" } },
];

export default function OnboardingScreen({ onDone }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { width, height } = useWindowDimensions();
  const gutter = gutterFor(width);
  // The picture takes ~40% of the screen height: it fits small phones and
  // doesn't push the text off screen; never taller than the design's 340.
  const compactHeight = height < 700;
  const artHeight = Math.round(Math.min(340, Math.max(220, height * 0.4)));
  const scrollX = useRef(new Animated.Value(0)).current;
  const listRef = useRef(null);
  const [page, setPage] = useState(0);
  const last = page === SLIDES.length - 1;

  function next() {
    if (last) {
      onDone();
      return;
    }
    listRef.current?.scrollTo({ x: (page + 1) * width, animated: !motionOff() });
    setPage(page + 1);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.top}>
        {!last ? (
          <Pressable onPress={onDone} accessibilityRole="button" hitSlop={10}>
            <Text style={styles.skip}>{t("skip")}</Text>
          </Pressable>
        ) : null}
      </View>

      <Animated.ScrollView
        ref={listRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={styles.flex}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / width))}
      >
        {SLIDES.map((slide, index) => {
          // The picture drifts a little slower than the page for a sense of depth.
          const parallax = scrollX.interpolate({
            inputRange: [(index - 1) * width, index * width, (index + 1) * width],
            outputRange: [width * 0.25, 0, -width * 0.25],
            extrapolate: "clamp",
          });
          return (
            <View key={slide.n} style={[styles.slide, { width, paddingHorizontal: gutter }]}>
              <View style={styles.slideInner}>
              <View style={[styles.art, { height: artHeight, marginBottom: compactHeight ? space[5] : space[8] }]}>
                <View style={styles.archBlue} />
                <View style={styles.archTeal} />
                <Animated.View style={{ transform: [{ translateX: parallax }] }}>
                <Float style={styles.cards} distance={5}>
                  {[slide.a, slide.b].map((card, i) => {
                    const key = `onb${slide.n}Card${i ? "B" : "A"}`;
                    return (
                      <View key={key} style={styles.card}>
                        <IconTile icon={card.icon} tone={card.tone} size={40} />
                        <View style={styles.flex}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {t(key)}
                          </Text>
                          <Text style={styles.cardSub} numberOfLines={1}>
                            {t(`${key}Sub`)}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </Float>
                </Animated.View>
              </View>
              <Text style={styles.title} accessibilityRole="header">
                {t(`onb${slide.n}Title`)}
              </Text>
              <Text style={styles.body}>{t(`onb${slide.n}Body`)}</Text>
              </View>
            </View>
          );
        })}
      </Animated.ScrollView>

      <View style={[styles.footer, { paddingHorizontal: gutter }]}>
        <View style={styles.dots} accessibilityLabel={`${page + 1} / ${SLIDES.length}`}>
          {SLIDES.map((slide, index) => {
            const range = [(index - 1) * width, index * width, (index + 1) * width];
            return (
              <Animated.View
                key={slide.n}
                style={[
                  styles.dot,
                  {
                    opacity: scrollX.interpolate({ inputRange: range, outputRange: [0.35, 1, 0.35], extrapolate: "clamp" }),
                    transform: [
                      { scaleX: scrollX.interpolate({ inputRange: range, outputRange: [1, 2.6, 1], extrapolate: "clamp" }) },
                    ],
                  },
                ]}
              />
            );
          })}
        </View>
        <PrimaryButton title={t(last ? "onbStart" : "onbNext")} onPress={next} />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1, minWidth: 0 },
  top: { height: 44, alignItems: "flex-end", justifyContent: "center", paddingHorizontal: space[5] },
  skip: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  slide: { alignItems: "center" },
  slideInner: { width: "100%", maxWidth: MAX_FORM, gap: space[3] },
  art: {
    borderRadius: 28,
    backgroundColor: c.brandSurface, backgroundImage: gradients.night,
    overflow: "hidden",
    justifyContent: "flex-end",
    padding: space[5],
    marginBottom: space[8],
  },
  archBlue: {
    position: "absolute",
    top: -40,
    right: 40,
    width: 140,
    height: 240,
    borderRadius: 70,
    backgroundColor: c.blue,
  },
  archTeal: {
    position: "absolute",
    top: 10,
    right: -20,
    width: 120,
    height: 260,
    borderRadius: 60,
    backgroundColor: c.teal,
    opacity: 0.9,
  },
  cards: { gap: space[3], marginBottom: space[4] },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    backgroundColor: c.surface,
    borderRadius: radius.l,
    padding: space[3],
  },
  cardTitle: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  cardSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: c.textSecondary },
  title: { ...type.h1, color: c.textPrimary },
  body: { ...type.body, color: c.textSecondary },
  footer: { width: "100%", maxWidth: MAX_FORM, alignSelf: "center", paddingBottom: space[3], gap: space[5] },
  dots: { flexDirection: "row", gap: 16, paddingLeft: 8 },
  dot: { width: 8, height: 6, borderRadius: 3, backgroundColor: c.blue },
});
