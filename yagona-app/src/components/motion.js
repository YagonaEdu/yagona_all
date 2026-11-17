// Small motion kit built on React Native's own Animated API (no extra
// packages). Everything respects the system "Reduce Motion" setting.
import { Children, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, Text } from "react-native";

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((value) => {
    reduceMotion = Boolean(value);
  })
  .catch(() => {});
AccessibilityInfo.addEventListener?.("reduceMotionChanged", (value) => {
  reduceMotion = Boolean(value);
});

export function motionOff() {
  return reduceMotion;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// A Pressable that shrinks a little under the finger and springs back.
export function PressableScale({ style, scaleTo = 0.97, onPressIn, onPressOut, disabled, children, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);

  function to(value) {
    if (reduceMotion) return;
    Animated.spring(scale, { toValue: value, useNativeDriver: true, speed: 40, bounciness: value === 1 ? 6 : 0 }).start();
  }

  const resolved = typeof style === "function" ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        setPressed(true);
        to(scaleTo);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        to(1);
        onPressOut?.(event);
      }}
      style={[resolved, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

// Fades and lifts its content in when it first appears.
export function FadeIn({ delay = 0, offset = 12, duration = 320, style, children }) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(progress, {
      toValue: 1,
      duration,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [progress, delay, duration]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Shows children one after another (a short cascade). Only the first
// `max` items wait; later ones appear together so long lists stay quick.
// `gap` keeps the parent's spacing for components that return several
// siblings in a fragment.
export function Stagger({ step = 45, max = 8, gap, children }) {
  return Children.toArray(children).map((child, index) => (
    <FadeIn key={child.key ?? index} delay={Math.min(index, max) * step} style={gap ? { gap } : null}>
      {child}
    </FadeIn>
  ));
}

// Pops in with a spring: used for badges and success marks.
export function PopIn({ delay = 0, style, children }) {
  const scale = useRef(new Animated.Value(reduceMotion ? 1 : 0.4)).current;
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, delay, useNativeDriver: true, speed: 10, bounciness: 12 }),
      Animated.timing(opacity, { toValue: 1, delay, duration: 180, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity, delay]);
  return <Animated.View style={[style, { opacity, transform: [{ scale }] }]}>{children}</Animated.View>;
}

// Returns [animatedStyle, shake()] for a quick "no" wiggle.
export function useShake() {
  const x = useRef(new Animated.Value(0)).current;
  function shake() {
    if (reduceMotion) return;
    x.setValue(0);
    Animated.sequence(
      [10, -10, 7, -7, 3, 0].map((toValue) =>
        Animated.timing(x, { toValue, duration: 45, useNativeDriver: true }),
      ),
    ).start();
  }
  return [{ transform: [{ translateX: x }] }, shake];
}

// Counts a number up to its new value.
export function CountUp({ value, duration = 700, style, suffix = "" }) {
  const target = Number(value) || 0;
  const anim = useRef(new Animated.Value(reduceMotion ? target : 0)).current;
  const [shown, setShown] = useState(reduceMotion ? target : 0);
  useEffect(() => {
    if (reduceMotion) {
      setShown(target);
      return undefined;
    }
    const id = anim.addListener(({ value: v }) => setShown(Math.round(v)));
    Animated.timing(anim, {
      toValue: target,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    return () => anim.removeListener(id);
  }, [anim, target, duration]);
  return <Text style={style}>{`${shown}${suffix}`}</Text>;
}

// A number that counts up, or plain text when it is not a number ("—", "2/3").
export function CountText({ value, suffix = "", style, numberOfLines, adjustsFontSizeToFit }) {
  if (Number.isInteger(value)) return <CountUp value={value} suffix={suffix} style={style} />;
  return (
    <Text style={style} numberOfLines={numberOfLines} adjustsFontSizeToFit={adjustsFontSizeToFit}>
      {value == null ? "—" : `${value}`}
    </Text>
  );
}

// A chart bar that grows from the bottom to `pct` (0–100).
export function GrowBar({ pct, color, delay = 0, style }) {
  const value = Math.max(0, Math.min(100, Number(pct) || 0));
  const height = useRef(new Animated.Value(reduceMotion ? value : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      height.setValue(value);
      return;
    }
    Animated.timing(height, {
      toValue: value,
      duration: 650,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [height, value, delay]);
  return (
    <Animated.View
      style={[
        style,
        { backgroundColor: color, height: height.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }) },
      ]}
    />
  );
}

// A small dot that breathes (grows and fades) — the "lesson is going on" signal.
export function LiveDot({ color = "#FFFFFF", size = 8 }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.timing(progress, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);
  const ring = {
    position: "absolute",
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: color,
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
  };
  return (
    <Animated.View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Animated.View style={ring} />
      <Animated.View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </Animated.View>
  );
}

// Plays a soft "new card" entrance each time `id` changes (swipe review).
export function useEnter(id) {
  const progress = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    progress.setValue(0);
    Animated.spring(progress, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6 }).start();
  }, [progress, id]);
  return {
    opacity: progress,
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }],
  };
}

// Gently pulses opacity; used by loading skeletons.
export function usePulse() {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 650, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return opacity;
}

// Floats a small label (e.g. "+5 ★") up and away.
export function FloatUp({ trigger, style, children }) {
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!trigger || reduceMotion) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [trigger, progress]);
  if (!trigger || reduceMotion) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        style,
        {
          opacity: progress.interpolate({ inputRange: [0, 0.15, 0.7, 1], outputRange: [0, 1, 1, 0] }),
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -36] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// ---------- Playful extras ----------

const CONFETTI_COLORS = ["#2D6BEA", "#14A39A", "#E8920C", "#7357D9", "#E5484D", "#F5C542"];

// A one-shot burst of confetti from the top centre. Pieces are plain
// rotated rectangles in the brand colours, all on the native driver.
export function Confetti({ count = 36, trigger = 1, style }) {
  const pieces = useRef(
    Array.from({ length: count }, (_, i) => ({
      progress: new Animated.Value(0),
      x: (Math.random() - 0.5) * 360,
      lift: 120 + Math.random() * 120,
      fall: 420 + Math.random() * 260,
      spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
      size: 6 + Math.random() * 6,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      delay: Math.random() * 160,
    })),
  ).current;

  useEffect(() => {
    if (!trigger || reduceMotion) return;
    Animated.parallel(
      pieces.map((piece) => {
        piece.progress.setValue(0);
        return Animated.timing(piece.progress, {
          toValue: 1,
          duration: 1500 + Math.random() * 600,
          delay: piece.delay,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        });
      }),
    ).start();
  }, [trigger, pieces]);

  if (!trigger || reduceMotion) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 80, left: 0, right: 0, alignItems: "center" }, style]}>
      {pieces.map((piece, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            width: piece.size,
            height: piece.size * 1.6,
            borderRadius: 2,
            backgroundColor: piece.color,
            opacity: piece.progress.interpolate({ inputRange: [0, 0.75, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateX: piece.progress.interpolate({ inputRange: [0, 1], outputRange: [0, piece.x] }) },
              {
                translateY: piece.progress.interpolate({
                  inputRange: [0, 0.3, 1],
                  outputRange: [0, -piece.lift, piece.fall],
                }),
              },
              {
                rotate: piece.progress.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${piece.spin}deg`] }),
              },
            ],
          }}
        />
      ))}
    </Animated.View>
  );
}

// Slow up-and-down "breathing" float for logos and illustrations.
export function Float({ distance = 6, duration = 2400, style, children }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(t, { toValue: 0, duration: duration / 2, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t, duration]);
  return (
    <Animated.View
      style={[style, { transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -distance] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

// A soft glow ring that pulses behind its child to invite a tap.
export function Glow({ color = "#2D6BEA", radius = 16, style, children }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(t, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.delay(900),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [t]);
  return (
    <Animated.View style={style}>
      {reduceMotion ? null : (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            borderRadius: radius,
            backgroundColor: color,
            opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [
              { scaleX: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) },
              { scaleY: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) },
            ],
          }}
        />
      )}
      {children}
    </Animated.View>
  );
}

// A hand that waves a few times when it appears.
export function Wave({ size = 26, style }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    Animated.sequence([
      Animated.delay(400),
      ...[1, -1, 1, -1, 0].map((toValue) =>
        Animated.timing(t, { toValue, duration: 140, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ),
    ]).start();
  }, [t]);
  return (
    <Animated.Text
      style={[
        { fontSize: size },
        style,
        { transform: [{ rotate: t.interpolate({ inputRange: [-1, 1], outputRange: ["-18deg", "18deg"] }) }] },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      👋
    </Animated.Text>
  );
}
