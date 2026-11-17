// Brand buttons of the teacher's cabinet, drawn after the Yagona logo:
//  - the blue button is the logo's leaves (bright blue into navy),
//  - the teal button is the logo's sphere (light teal into deep teal),
//  - a thin eight-point girih star from the logo's dome sits on the right
//    and turns when the button is pressed,
//  - a soft light sweeps across now and then, like light on glass.
// Press: a spring squeeze, the icon nudges forward. Everything stops when the
// system "Reduce Motion" setting is on. Same props as components/ui PrimaryButton.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import { motionOff } from "../components/motion";
import { radius, space, type, useStyles, useTheme } from "../theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Gradients taken from the logo artwork.
export const BRAND = {
  blue: { stops: ["#3D8DFF", "#1E5FE6", "#143A9C", "#14275E"], glow: "#1E5FE6" },
  teal: { stops: ["#2FE3D2", "#17B3A3", "#12998B", "#0B6B62"], glow: "#12998B" },
  red: { stops: ["#FF7A7E", "#E5484D", "#C83237", "#9E2328"], glow: "#E5484D" },
  amber: { stops: ["#FFC15A", "#F0A23A", "#E8920C", "#B86F05"], glow: "#E8920C" },
};

// The eight-point girih star: 16 points between the outer and inner radius.
export function starPoints(cx, cy, outer, inner) {
  return Array.from({ length: 16 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI / 8) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
}

// SVG gradient ids must be unique on screen.
let gradientSeq = 0;
function useGradientId(prefix) {
  const id = useRef(null);
  if (!id.current) {
    gradientSeq += 1;
    id.current = `${prefix}${gradientSeq}`;
  }
  return id.current;
}

// Gradient fill + a glassy top highlight, laid under the button content.
export function GradientFill({ stops, rx, highlight = 0.22 }) {
  const id = useGradientId("bg");
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={`${id}f`} x1="0" y1="0" x2="1" y2="1">
          {stops.map((color, i) => (
            <Stop key={color + i} offset={i / (stops.length - 1)} stopColor={color} />
          ))}
        </LinearGradient>
        <LinearGradient id={`${id}h`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={highlight} />
          <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" rx={rx} ry={rx} fill={`url(#${id}f)`} />
      <Rect x="0" y="0" width="100%" height="100%" rx={rx} ry={rx} fill={`url(#${id}h)`} />
    </Svg>
  );
}

// A diagonal band of light that crosses the button every few seconds.
export function Shine({ width, height, active = true }) {
  const x = useRef(new Animated.Value(0)).current;
  const id = useGradientId("sh");
  useEffect(() => {
    if (!active || !width || motionOff()) return undefined;
    // Start at a random moment so a screen of buttons doesn't flash at once.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(2400 + Math.random() * 2600),
        Animated.timing(x, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, width, x]);
  if (!width) return null;
  const band = Math.max(48, height * 1.1);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.shine,
        {
          width: band,
          transform: [
            { translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-band * 1.5, width + band] }) },
            { skewX: "-20deg" },
          ],
        },
      ]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.38" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

// The logo's girih star, outlined.
export function Ornament({ size, color = "#FFFFFF", opacity = 0.22 }) {
  const c = size / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Polygon points={starPoints(c, c, c * 0.95, c * 0.66)} fill="none" stroke={color} strokeOpacity={opacity} strokeWidth={1.6} />
      <Polygon points={starPoints(c, c, c * 0.56, c * 0.38)} fill="none" stroke={color} strokeOpacity={opacity * 0.8} strokeWidth={1.4} />
    </Svg>
  );
}

// Shared press spring: 0 = at rest, 1 = held down.
export function usePress() {
  const press = useRef(new Animated.Value(0)).current;
  const to = (value) => {
    if (motionOff()) return;
    Animated.spring(press, {
      toValue: value,
      useNativeDriver: true,
      speed: value ? 50 : 16,
      bounciness: value ? 0 : 10,
    }).start();
  };
  return { press, down: () => to(1), up: () => to(0) };
}

export function PrimaryButton({ title, onPress, busy, disabled, icon, tone = "blue", variant = "solid" }) {
  const s = useStyles(makeStyles);
  const { colors } = useTheme();
  const { press, down, up } = usePress();
  const [size, setSize] = useState({ width: 0, height: 54 });
  const solid = variant === "solid" && tone !== "light" && tone !== "gray";
  const brand = BRAND[tone] || BRAND.blue;
  const inactive = disabled || busy;

  // Light (white on navy), gray and outline buttons keep a calm flat look.
  const flatBg = tone === "light" ? colors.onPrimary : colors.surface;
  const fg = solid ? "#FFFFFF" : tone === "light" ? colors.navy : tone === "red" ? colors.red : colors.textPrimary;
  const accent = solid ? "#FFFFFF" : tone === "teal" ? colors.teal : tone === "red" ? colors.red : colors.blue;

  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.965] });
  const spin = press.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "45deg"] });
  const nudge = press.interpolate({ inputRange: [0, 1], outputRange: [0, 3] });
  const star = size.height * 1.9;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!inactive, busy: !!busy }}
      disabled={inactive}
      onPress={onPress}
      onPressIn={down}
      onPressOut={up}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
      style={[
        s.button,
        // A base colour under the gradient: Android draws elevation only over a background.
        solid ? [s.glow, { shadowColor: brand.glow, backgroundColor: brand.stops[2] }] : [{ backgroundColor: flatBg }, variant === "outline" && s.outline],
        inactive && s.disabled,
        { transform: [{ scale }] },
      ]}
    >
      <View style={s.clip} pointerEvents="none">
        {solid ? <GradientFill stops={brand.stops} rx={radius.l} /> : null}
        <Animated.View
          style={[s.ornament, { width: star, height: star, right: -star * 0.28, top: (size.height - star) / 2, transform: [{ rotate: spin }] }]}
        >
          <Ornament size={star} color={accent} opacity={solid ? 0.24 : 0.14} />
        </Animated.View>
        {solid ? <Shine width={size.width} height={size.height} active={!inactive} /> : null}
      </View>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={s.inner}>
          {icon ? (
            <Animated.View style={{ transform: [{ translateX: nudge }] }}>
              <Ionicons name={icon} size={20} color={accent} />
            </Animated.View>
          ) : null}
          <Text style={[s.label, { color: fg }]} numberOfLines={1}>
            {title}
          </Text>
        </View>
      )}
    </AnimatedPressable>
  );
}

// The round «+» in the middle of the tab bar: the logo's teal sphere with a
// slowly turning girih star around it that breathes in and out.
export function BrandFab({ onPress, accessibilityLabel, size = 54 }) {
  const { press, down, up } = usePress();
  const idle = useRef(new Animated.Value(0)).current;
  const id = useGradientId("fab");

  useEffect(() => {
    if (motionOff()) return undefined;
    const loop = Animated.loop(Animated.timing(idle, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [idle]);

  const ring = size * 1.45;
  const offset = (size - ring) / 2;
  const turn = idle.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const halo = idle.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0.25, 0.6, 0.25, 0.6, 0.25] });
  const plus = press.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] });
  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] });
  const c = size / 2;

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={down}
      onPressOut={up}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      style={[styles.fabWrap, { width: size, height: size, transform: [{ scale }] }]}
    >
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", left: offset, top: offset, width: ring, height: ring, opacity: halo, transform: [{ rotate: turn }] }}
      >
        <Svg width={ring} height={ring} viewBox={`0 0 ${ring} ${ring}`}>
          <Polygon points={starPoints(ring / 2, ring / 2, ring / 2 - 1, ring * 0.37)} fill="none" stroke="#12998B" strokeWidth={1.6} />
        </Svg>
      </Animated.View>
      <View style={[styles.fab, { width: size, height: size, borderRadius: c }]}>
        <Svg style={StyleSheet.absoluteFill} width={size} height={size}>
          <Defs>
            <RadialGradient id={id} cx="35%" cy="30%" r="75%">
              <Stop offset="0" stopColor="#3FF0DE" />
              <Stop offset="0.55" stopColor="#14A797" />
              <Stop offset="1" stopColor="#0A6158" />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width={size} height={size} rx={c} ry={c} fill={`url(#${id})`} />
        </Svg>
        <Animated.View style={{ transform: [{ rotate: plus }] }}>
          <Ionicons name="add" size={30} color="#FFFFFF" />
        </Animated.View>
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  shine: { position: "absolute", top: 0, bottom: 0, left: 0 },
  fabWrap: { alignItems: "center", justifyContent: "center", marginTop: -4 },
  fab: {
    backgroundColor: "#12998B",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#12998B",
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
});

const makeStyles = (c) => ({
  button: {
    minHeight: 54,
    alignSelf: "stretch",
    borderRadius: radius.l,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[5],
  },
  glow: {
    shadowOpacity: c.scheme === "dark" ? 0.5 : 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 6,
  },
  outline: { borderWidth: 1.5, borderColor: c.border },
  clip: { ...StyleSheet.absoluteFillObject, borderRadius: radius.l, overflow: "hidden" },
  ornament: { position: "absolute" },
  inner: { flexDirection: "row", alignItems: "center", gap: space[2], maxWidth: "100%" },
  label: { ...type.button, flexShrink: 1 },
  disabled: { opacity: 0.5 },
});
