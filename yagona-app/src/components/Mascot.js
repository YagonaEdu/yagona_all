// «Яги» — a wolf cub in a graduation cap. Drawn with plain Views (no images), so it scales to any
// size and works in light and dark themes. Moods: happy, wow, cheer.
import { useEffect, useRef } from "react";
import { Animated, Easing, Text, View } from "react-native";
import { radius, space, type, useStyles } from "../theme";
import { motionOff } from "./motion";

const FUR = "#A9B6D3";
const FUR_GRADIENT = "linear-gradient(170deg, #C3CDE4 0%, #8E9CC0 100%)";
const FUR_DARK = "#6F7EA6";
const LIGHT = "#F4F6FB";
const NAVY = "#14275E";
const PINK = "#F27A7E";
const OUTLINE = "rgba(20,39,94,0.14)";

export function Mascot({ size = 72, mood = "happy", style }) {
  const s = size / 100; // everything below is drawn on a 100×100 grid
  const blink = useRef(new Animated.Value(1)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const wag = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (motionOff()) return undefined;
    const cheer = mood === "cheer";
    const blinking = Animated.loop(
      Animated.sequence([
        Animated.delay(2600 + Math.random() * 1500),
        Animated.timing(blink, { toValue: 0.1, duration: 80, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 1, duration: 120, useNativeDriver: true }),
      ]),
    );
    const bobbing = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: 1,
          duration: cheer ? 380 : 1400,
          easing: cheer ? Easing.out(Easing.quad) : Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: cheer ? 420 : 1400,
          easing: cheer ? Easing.bounce : Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const wagging = Animated.loop(
      Animated.sequence([
        Animated.timing(wag, { toValue: 1, duration: cheer ? 260 : 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(wag, { toValue: 0, duration: cheer ? 260 : 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    blinking.start();
    bobbing.start();
    wagging.start();
    return () => {
      blinking.stop();
      bobbing.stop();
      wagging.stop();
    };
  }, [blink, bob, wag, mood]);

  const lift = bob.interpolate({ inputRange: [0, 1], outputRange: [0, mood === "cheer" ? -16 * s : -4 * s] });
  const squash = bob.interpolate({ inputRange: [0, 1], outputRange: [1, mood === "cheer" ? 1.04 : 1.01] });
  const tailTurn = wag.interpolate({ inputRange: [0, 1], outputRange: ["-58deg", "-28deg"] });

  // Tall pointed wolf ear: a diamond squeezed sideways, tilted outwards.
  const ear = (left, turn) => (
    <View
      style={{
        position: "absolute",
        top: 2 * s,
        left: left * s,
        width: 30 * s,
        height: 38 * s,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ rotate: `${turn}deg` }],
      }}
    >
      <View
        style={{
          width: 28 * s,
          height: 28 * s,
          borderRadius: 4 * s,
          backgroundColor: FUR_DARK,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scaleX: 0.62 }, { rotate: "45deg" }],
        }}
      >
        <View style={{ width: 15 * s, height: 15 * s, borderRadius: 3 * s, backgroundColor: "#F9C6C8" }} />
      </View>
    </View>
  );

  const eye = (left) => (
    <Animated.View
      style={{
        position: "absolute",
        top: 39 * s,
        left: left * s,
        width: 16 * s,
        height: 18 * s,
        borderRadius: 9 * s,
        backgroundColor: "#FFFFFF",
        borderWidth: 1 * s,
        borderColor: OUTLINE,
        alignItems: "center",
        justifyContent: "center",
        transform: [{ scaleY: blink }],
      }}
    >
      <View
        style={{ width: 12 * s, height: 13 * s, borderRadius: 7 * s, backgroundColor: "#12998B", alignItems: "center", justifyContent: "center" }}
      >
        <View style={{ width: 6 * s, height: 8 * s, borderRadius: 4 * s, backgroundColor: NAVY }} />
        <View
          style={{ position: "absolute", top: 2 * s, left: 2.5 * s, width: 3.5 * s, height: 3.5 * s, borderRadius: 2 * s, backgroundColor: "#FFFFFF" }}
        />
      </View>
    </Animated.View>
  );

  const mouth =
    mood === "wow" ? (
      <View
        style={{ position: "absolute", top: 64 * s, left: 45 * s, width: 10 * s, height: 11 * s, borderRadius: 6 * s, backgroundColor: NAVY }}
      />
    ) : (
      <View
        style={{
          position: "absolute",
          top: 64 * s,
          left: 42 * s,
          width: 16 * s,
          height: (mood === "cheer" ? 10 : 7) * s,
          borderBottomLeftRadius: 9 * s,
          borderBottomRightRadius: 9 * s,
          backgroundColor: NAVY,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "flex-end",
        }}
      >
        <View style={{ width: 8 * s, height: 4 * s, borderTopLeftRadius: 4 * s, borderTopRightRadius: 4 * s, backgroundColor: PINK }} />
      </View>
    );

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width: size, height: size }, style, { transform: [{ translateY: lift }, { scaleX: squash }] }]}
    >
      {/* shadow */}
      <View
        style={{
          position: "absolute",
          bottom: -4 * s,
          left: 20 * s,
          width: 60 * s,
          height: 8 * s,
          borderRadius: 8 * s,
          backgroundColor: "rgba(20,39,94,0.12)",
        }}
      />
      {/* bushy tail with a light tip, wagging behind the body */}
      <Animated.View
        style={{
          position: "absolute",
          top: 68 * s,
          left: 60 * s,
          width: 42 * s,
          height: 18 * s,
          borderTopLeftRadius: 6 * s,
          borderBottomLeftRadius: 6 * s,
          borderTopRightRadius: 12 * s,
          borderBottomRightRadius: 12 * s,
          backgroundColor: FUR_DARK,
          alignItems: "flex-end",
          overflow: "hidden",
          transform: [{ rotate: tailTurn }],
        }}
      >
        <View style={{ width: 12 * s, height: 18 * s, borderRadius: 9 * s, backgroundColor: LIGHT }} />
      </Animated.View>
      {/* body */}
      <View
        style={{
          position: "absolute",
          top: 68 * s,
          left: 24 * s,
          width: 52 * s,
          height: 30 * s,
          borderRadius: 22 * s,
          backgroundImage: FUR_GRADIENT,
          backgroundColor: FUR,
          borderWidth: 1 * s,
          borderColor: OUTLINE,
        }}
      />
      {/* light chest */}
      <View style={{ position: "absolute", top: 72 * s, left: 38 * s, width: 24 * s, height: 20 * s, borderRadius: 12 * s, backgroundColor: LIGHT }} />
      {/* paws */}
      <View style={{ position: "absolute", top: 89 * s, left: 29 * s, width: 17 * s, height: 10 * s, borderRadius: 6 * s, backgroundColor: LIGHT, borderWidth: 1 * s, borderColor: OUTLINE }} />
      <View style={{ position: "absolute", top: 89 * s, left: 54 * s, width: 17 * s, height: 10 * s, borderRadius: 6 * s, backgroundColor: LIGHT, borderWidth: 1 * s, borderColor: OUTLINE }} />
      {ear(8, -16)}
      {ear(62, 16)}
      {/* head */}
      <View
        style={{
          position: "absolute",
          top: 20 * s,
          left: 6 * s,
          width: 88 * s,
          height: 60 * s,
          borderTopLeftRadius: 42 * s,
          borderTopRightRadius: 42 * s,
          borderBottomLeftRadius: 32 * s,
          borderBottomRightRadius: 32 * s,
          backgroundImage: FUR_GRADIENT,
          backgroundColor: FUR,
          borderWidth: 1 * s,
          borderColor: OUTLINE,
        }}
      />
      {/* light face mask around the eyes and muzzle, with a dark V on the forehead */}
      <View style={{ position: "absolute", top: 36 * s, left: 18 * s, width: 30 * s, height: 30 * s, borderRadius: 15 * s, backgroundColor: LIGHT }} />
      <View style={{ position: "absolute", top: 36 * s, left: 52 * s, width: 30 * s, height: 30 * s, borderRadius: 15 * s, backgroundColor: LIGHT }} />
      <View style={{ position: "absolute", top: 52 * s, left: 30 * s, width: 40 * s, height: 26 * s, borderRadius: 14 * s, backgroundColor: LIGHT }} />
      <View
        style={{
          position: "absolute",
          top: 56 * s,
          left: 44 * s,
          width: 12 * s,
          height: 8 * s,
          borderTopLeftRadius: 4 * s,
          borderTopRightRadius: 4 * s,
          borderBottomLeftRadius: 6 * s,
          borderBottomRightRadius: 6 * s,
          backgroundColor: NAVY,
        }}
      />
      {mouth}
      {eye(25)}
      {eye(59)}
      {/* cheeks */}
      <View style={{ position: "absolute", top: 57 * s, left: 15 * s, width: 12 * s, height: 7 * s, borderRadius: 4 * s, backgroundColor: "rgba(242,122,126,0.45)" }} />
      <View style={{ position: "absolute", top: 57 * s, left: 73 * s, width: 12 * s, height: 7 * s, borderRadius: 4 * s, backgroundColor: "rgba(242,122,126,0.45)" }} />
      {/* graduation cap */}
      <View
        style={{
          position: "absolute",
          top: 2 * s,
          left: 30 * s,
          width: 40 * s,
          height: 40 * s,
          transform: [{ scaleY: 0.42 }, { rotate: "45deg" }],
          backgroundColor: NAVY,
          borderRadius: 4 * s,
        }}
      />
      <View
        style={{ position: "absolute", top: 18 * s, left: 39 * s, width: 22 * s, height: 9 * s, backgroundColor: NAVY, borderBottomLeftRadius: 5 * s, borderBottomRightRadius: 5 * s }}
      />
      <View style={{ position: "absolute", top: 12 * s, left: 68 * s, width: 2 * s, height: 16 * s, backgroundColor: "#F5A524" }} />
      <View style={{ position: "absolute", top: 26 * s, left: 65 * s, width: 8 * s, height: 8 * s, borderRadius: 4 * s, backgroundColor: "#F5A524" }} />
    </Animated.View>
  );
}

// Mascot with a speech bubble: «Яги» gives a tip.
export function MascotTip({ title, text, mood = "happy", size = 64, children }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row}>
      <Mascot size={size} mood={mood} />
      <View style={styles.bubble}>
        <View style={styles.tail} />
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{text}</Text>
        {children}
      </View>
    </View>
  );
}

const makeStyles = (c) => ({
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[3] },
  bubble: {
    flex: 1,
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderBottomLeftRadius: 6,
    padding: space[4],
    gap: 4,
    borderWidth: 1,
    borderColor: c.border,
  },
  tail: {
    position: "absolute",
    left: -6,
    bottom: 10,
    width: 12,
    height: 12,
    backgroundColor: c.surface,
    borderLeftWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.border,
    transform: [{ rotate: "45deg" }],
  },
  title: { fontSize: 12, letterSpacing: 0.6, fontFamily: "Inter_700Bold", color: c.teal },
  text: { ...type.bodySmall, fontFamily: "Inter_500Medium", color: c.textPrimary },
});
