import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useScrollToTop } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLanguage } from "../i18n/LanguageContext";
import { initials } from "../home/formatters";
import { motionOff, PressableScale, Stagger, usePulse } from "./motion";
import { GirihMedallion, GirihStar } from "./BrandPattern";
import { cardShadow, radius, space, type, useStyles, useTheme } from "../theme";
import { MAX_SHEET, MIN_TOUCH, useLayout } from "../layout";

const AnimatedSafeArea = Animated.createAnimatedComponent(SafeAreaView);

export function YagonaLogo({ size = 88 }) {
  return (
    <Image
      source={require("../../assets/yagona-emblem.png")}
      style={{ width: size, height: size, backgroundColor: "transparent" }}
      accessibilityLabel="Yagona"
      resizeMode="contain"
    />
  );
}

/* ---------- Screen scaffolding ---------- */

export function Screen({
  title,
  onBack,
  right,
  children,
  refreshing,
  onRefresh,
  footer,
  scroll = true,
  contentStyle,
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  // One centred column on every screen size; side padding grows with the screen.
  const { column } = useLayout();
  // Tapping the tab you're already on scrolls back to the top.
  const scrollRef = useRef(null);
  useScrollToTop(scrollRef);
  const header = title || onBack || right ? (
    <ScreenHeader title={title} onBack={onBack} right={right} large={!onBack} />
  ) : null;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[styles.content, column, contentStyle]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={Boolean(refreshing)}
                onRefresh={onRefresh}
                tintColor={colors.textPrimary}
              />
            ) : undefined
          }
        >
          {header}
          <Stagger gap={space[4]}>{children}</Stagger>
        </ScrollView>
      ) : (
        <View style={[styles.content, column, styles.flex, contentStyle]}>
          {header}
          {children}
        </View>
      )}
      {footer ? (
        <View style={styles.footer}>
          <View style={column}>{footer}</View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function ScreenHeader({ title, onBack, right, large }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <View style={styles.header}>
      {onBack ? (
        <IconButton icon="chevron-back" onPress={onBack} label={t("back")} />
      ) : null}
      <Text
        style={[large ? styles.headerLarge : styles.headerTitle, styles.flex]}
        numberOfLines={1}
        accessibilityRole="header"
      >
        {title}
      </Text>
      {right || null}
    </View>
  );
}

export function IconButton({ icon, onPress, label, badge, tone = "surface" }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <PressableScale
      scaleTo={0.9}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.iconBtn,
        tone === "ghost" && styles.iconBtnGhost,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={22} color={tone === "ghost" ? colors.onPrimary : colors.textPrimary} />
      {badge ? <View style={styles.iconDot} /> : null}
    </PressableScale>
  );
}

/* ---------- Building blocks ---------- */

export function Card({ children, style, onPress, accessibilityLabel }) {
  const styles = useStyles(makeStyles);
  if (onPress) {
    return (
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[styles.card, style]}
      >
        {children}
      </PressableScale>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

// Section heading with the brand's girih star as a bullet instead of a big
// bold title on every block: quieter hierarchy, one recognisable detail.
export function SectionTitle({ title, action, onAction }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.sectionRow}>
      <View style={styles.sectionLeft}>
        <GirihStar size={11} color={colors.teal} />
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {action ? (
        <Pressable
          onPress={onAction}
          hitSlop={10}
          accessibilityRole="button"
          style={({ pressed }) => [styles.sectionActionRow, pressed && styles.pressed]}
        >
          <Text style={styles.sectionAction}>{action}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.secondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const TONES = {
  blue: ["softBlue", "blue"],
  teal: ["softTeal", "teal"],
  amber: ["softAmber", "amber"],
  red: ["softRed", "red"],
  gray: ["softGray", "textSecondary"],
  violet: ["softViolet", "violet"],
};

export function toneColors(colors, tone) {
  const [bg, fg] = TONES[tone] || TONES.blue;
  return { bg: colors[bg], fg: colors[fg] };
}

export function Pill({ label, tone = "blue", dot = true, count }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { bg, fg } = toneColors(colors, tone);
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {dot ? <View style={[styles.pillDot, { backgroundColor: fg }]} /> : null}
      <Text style={[styles.pillText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
      {count != null ? <Text style={[styles.pillText, { color: fg }]}>{count}</Text> : null}
    </View>
  );
}

// One calm look for every icon tile: a soft tint with a coloured icon.
// `vivid` is kept for old call sites and only makes the icon a bit bolder.
export function IconTile({ icon, tone = "blue", size = 44 }) {
  const { colors } = useTheme();
  const { bg, fg } = toneColors(colors, tone);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={icon} size={size * 0.5} color={fg} />
    </View>
  );
}

// The server's preset avatars (users/avatars.py), drawn as emoji.
export const AVATAR_EMOJI = {
  fox: "🦊",
  owl: "🦉",
  panda: "🐼",
  cat: "🐱",
  lion: "🦁",
  koala: "🐨",
  frog: "🐸",
  bear: "🐻",
  rabbit: "🐰",
  penguin: "🐧",
  tiger: "🐯",
  unicorn: "🦄",
};

// A photo first, then a preset animal, then the initials.
export function Avatar({ name, size = 48, color, uri, avatar }) {
  const { colors } = useTheme();
  if (!uri && AVATAR_EMOJI[avatar]) {
    return (
      <View
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.softTeal, alignItems: "center", justifyContent: "center" }}
        accessibilityLabel={name}
      >
        <Text style={{ fontSize: size * 0.55, lineHeight: size * 0.75 }}>{AVATAR_EMOJI[avatar]}</Text>
      </View>
    );
  }
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.softGray }} accessibilityLabel={name} />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color || colors.teal,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{
          color: colors.onPrimary,
          fontFamily: "Inter_700Bold",
          fontSize: size * 0.36,
        }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

export function ProgressBar({ value, color, height = 8 }) {
  const { colors } = useTheme();
  const pct = Math.max(0, Math.min(1, Number(value) || 0));
  const width = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(width, { toValue: pct, duration: 600, useNativeDriver: false }).start();
  }, [width, pct]);
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: colors.track, overflow: "hidden" }}>
      <Animated.View
        style={{
          width: width.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
          height,
          borderRadius: height / 2,
          backgroundColor: color || colors.blue,
        }}
      />
    </View>
  );
}

export function Segmented({ options, value, onChange }) {
  const styles = useStyles(makeStyles);
  const compact = options.length > 3;
  return (
    <View style={styles.segment} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segmentItem, active && styles.segmentItemOn]}
          >
            <Text
              style={[styles.segmentText, compact && styles.segmentTextCompact, active && styles.segmentTextOn]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips({ options, value, onChange }) {
  const styles = useStyles(makeStyles);
  // The row bleeds to the screen edge on phones; on tablets it stays inside the column.
  const { gutter, tablet } = useLayout();
  const bleed = tablet ? 0 : gutter;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.chips, { paddingHorizontal: bleed }]}
      style={[styles.chipsWrap, { marginHorizontal: -bleed }]}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.chip, active && styles.chipOn]}
          >
            <Text style={[styles.chipText, active && styles.chipTextOn]}>{option.label}</Text>
            {option.count ? (
              <View style={[styles.chipCount, active && styles.chipCountOn]}>
                <Text style={[styles.chipCountText, active && styles.chipCountTextOn]}>
                  {option.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function ListRow({ icon, iconTone: statusTone, title, subtitle, right, onPress, danger, last }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  // Neutral icons by default, so colour is left for what it means
  // (red = owes / danger, teal = done). Callers pass `iconTone` for that;
  // the old decorative `tone` prop is ignored on purpose.
  const iconTone = danger ? "red" : statusTone || "gray";
  const body = (
    <>
      {icon ? <IconTile icon={icon} tone={iconTone} size={40} /> : null}
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, danger && { color: colors.red }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.rowSub} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right !== undefined ? right : onPress ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
      ) : null}
    </>
  );
  const style = [styles.row, !last && styles.rowGap];
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <PressableScale
      scaleTo={0.98}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {body}
    </PressableScale>
  );
}

export function EmptyState({ icon = "leaf-outline", title, body }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <View style={styles.empty}>
      <GirihMedallion size={92} color={colors.teal} fill={colors.softTeal}>
        <Ionicons name={icon} size={26} color={colors.teal} />
      </GirihMedallion>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
    </View>
  );
}

export function DemoNote() {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  return (
    <View style={styles.demo}>
      <Ionicons name="flask-outline" size={14} color={styles.demoText.color} />
      <Text style={styles.demoText}>{t("demoData")}</Text>
    </View>
  );
}

export function Skeleton({ height = 72 }) {
  const styles = useStyles(makeStyles);
  const opacity = usePulse();
  return <Animated.View style={[styles.skeleton, { height, opacity }]} />;
}

export function BottomSheet({ visible, onClose, title, subtitle, children }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  // The dim backdrop fades while the sheet itself slides up from the bottom.
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!visible) return;
    slide.setValue(0);
    if (motionOff()) {
      slide.setValue(1);
      return;
    }
    Animated.spring(slide, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 4 }).start();
  }, [visible, slide]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel={t("close")} />
      <AnimatedSafeArea
        edges={["bottom"]}
        style={[
          styles.sheet,
          { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [400, 0] }) }] },
        ]}
      >
        <View style={styles.sheetHandle} />
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text style={styles.sheetTitle}>{title}</Text>
            {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
          </View>
          <IconButton icon="close" onPress={onClose} label={t("close")} />
        </View>
        {children}
      </AnimatedSafeArea>
    </Modal>
  );
}

/* ---------- Forms ---------- */

export function Field({
  label,
  value,
  onChangeText,
  error,
  secureTextEntry,
  keyboardType,
  autoComplete,
  textContentType,
  placeholder,
  returnKeyType,
  onSubmitEditing,
  inputRef,
  inputMode,
  editable = true,
  rightAction,
  leftIcon,
  multiline,
  noPaste,
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.error : focused ? colors.blue : colors.border;

  return (
    <View style={styles.field}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          { borderColor, borderWidth: focused ? 1.5 : 1 },
          multiline && styles.inputWrapMulti,
        ]}
      >
        {leftIcon ? (
          <Ionicons name={leftIcon} size={20} color={colors.textSecondary} style={styles.leftIcon} />
        ) : null}
        <TextInput
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          style={[styles.input, multiline && styles.inputMulti]}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          inputMode={inputMode}
          autoComplete={autoComplete}
          textContentType={textContentType}
          autoCapitalize="none"
          autoCorrect={false}
          editable={editable}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          underlineColorAndroid="transparent"
          textAlignVertical={multiline ? "top" : "center"}
          multiline={multiline}
          contextMenuHidden={noPaste}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          accessibilityLabel={label || placeholder}
        />
        {rightAction ? <View style={styles.inputAction}>{rightAction}</View> : null}
      </View>
      {error ? (
        <Text style={styles.fieldError} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function PasswordRevealButton({ visible, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={visible ? t("hidePassword") : t("showPassword")}
      style={({ pressed }) => [styles.revealBtn, pressed && styles.pressed]}
    >
      <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={22} color={colors.textSecondary} />
    </Pressable>
  );
}

export function PrimaryButton({ title, onPress, busy, disabled, icon, tone = "blue", variant = "solid" }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const solid = variant === "solid";
  const bg = solid ? (tone === "teal" ? colors.teal : tone === "light" ? colors.onPrimary : colors.blue) : colors.surface;
  const fg = solid ? (tone === "light" ? colors.navy : colors.onPrimary) : colors.textPrimary;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: bg },
        !solid && styles.outline,
        pressed && styles.pressed,
        (disabled || busy) && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={styles.primaryInner}>
          {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
          <Text style={[styles.primaryLabel, { color: fg }]}>{title}</Text>
        </View>
      )}
    </PressableScale>
  );
}

export function TextAction({ title, onPress, align = "flex-end" }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      hitSlop={8}
      style={[styles.textAction, { alignItems: align }]}
    >
      <Text style={styles.textActionLabel}>{title}</Text>
    </Pressable>
  );
}

export function Notice({ children, tone = "error" }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  if (!children) return null;
  const info = tone === "info";
  return (
    <View style={[styles.notice, { backgroundColor: info ? colors.softBlue : colors.softRed }]}>
      <Text style={[styles.noticeText, { color: info ? colors.secondary : colors.error }]}>{children}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  safe: { flex: 1, backgroundColor: c.background },
  content: {
    paddingHorizontal: space[5],
    paddingTop: space[3],
    paddingBottom: space[12],
    // More air between blocks on every screen: easier to scan.
    gap: space[5],
  },
  footer: {
    paddingVertical: space[3],
    backgroundColor: c.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
  },
  headerLarge: { ...type.h1, color: c.textPrimary },
  headerTitle: { ...type.h2, color: c.textPrimary },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
    ...cardShadow(c),
  },
  iconBtnGhost: { backgroundColor: "rgba(255,255,255,0.14)", shadowOpacity: 0, elevation: 0 },
  iconDot: {
    position: "absolute",
    top: 9,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: c.red,
    borderWidth: 1.5,
    borderColor: c.surface,
  },
  pressed: { opacity: 0.75 },
  // Hairline edge instead of a floating soft shadow: reads as paper, not as a
  // generic "card UI kit". Radius a step tighter than the hero blocks.
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.l,
    padding: space[4],
    borderWidth: 1,
    borderColor: c.border,
  },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: space[3],
  },
  sectionLeft: { flexDirection: "row", alignItems: "center", gap: space[2], flexShrink: 1 },
  sectionTitle: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary, flexShrink: 1 },
  sectionActionRow: { flexDirection: "row", alignItems: "center", gap: 2, minHeight: 32 },
  sectionAction: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.secondary },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontSize: 12, lineHeight: 16, fontFamily: "Inter_600SemiBold" },
  segment: {
    flexDirection: "row",
    backgroundColor: c.segment,
    borderRadius: radius.m,
    padding: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 4,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentItemOn: { backgroundColor: c.surface, ...cardShadow(c) },
  segmentText: { ...type.bodySmall, color: c.textSecondary, fontFamily: "Inter_500Medium" },
  segmentTextCompact: { fontSize: 13 },
  segmentTextOn: { color: c.textPrimary, fontFamily: "Inter_700Bold" },
  chipsWrap: { marginHorizontal: -space[5], flexGrow: 0 },
  chips: { paddingHorizontal: space[5], gap: space[2] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: MIN_TOUCH,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipOn: { backgroundColor: c.accentSurface, borderColor: c.accentSurface },
  chipText: { ...type.bodySmall, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  chipTextOn: { color: c.onPrimary },
  chipCount: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    backgroundColor: c.softGray,
    alignItems: "center",
    justifyContent: "center",
  },
  chipCountOn: { backgroundColor: c.blue },
  chipCountText: { fontSize: 11, fontFamily: "Inter_700Bold", color: c.textSecondary },
  chipCountTextOn: { color: c.onPrimary },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 48 },
  rowGap: { marginBottom: space[3] },
  rowTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  rowSub: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary, marginTop: 2 },
  empty: { alignItems: "center", paddingVertical: space[8], gap: space[2] },
  emptyTitle: { ...type.h3, color: c.textPrimary, textAlign: "center", marginTop: space[2] },
  emptyBody: { ...type.bodySmall, color: c.textSecondary, textAlign: "center", paddingHorizontal: space[6] },
  demo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: c.softAmber,
  },
  demoText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: c.amber },
  skeleton: { borderRadius: radius.xl, backgroundColor: c.skeleton },
  sheetBackdrop: { flex: 1, backgroundColor: c.overlay },
  sheet: {
    // On tablets the sheet stays a comfortable width, centred.
    width: "100%",
    maxWidth: MAX_SHEET,
    alignSelf: "center",
    backgroundColor: c.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: space[5],
    paddingBottom: space[4],
    gap: space[3],
    maxHeight: "85%",
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: c.border,
    marginTop: space[3],
  },
  sheetTitle: { ...type.h2, color: c.textPrimary },
  field: { gap: space[2] },
  label: { fontSize: 13, lineHeight: 16, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  inputWrap: {
    minHeight: 52,
    borderRadius: radius.l,
    backgroundColor: c.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: space[4],
    paddingRight: 6,
    overflow: "hidden",
  },
  inputWrapMulti: { alignItems: "flex-start", paddingVertical: space[3] },
  leftIcon: { marginRight: space[3] },
  input: {
    flex: 1,
    minWidth: 0,
    height: 52,
    margin: 0,
    paddingVertical: 0,
    fontSize: 16,
    fontFamily: "Inter_500Medium",
    color: c.textPrimary,
  },
  inputMulti: { height: 140, paddingRight: space[3] },
  inputAction: { alignItems: "center", justifyContent: "center" },
  fieldError: { ...type.caption, color: c.error },
  revealBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  primary: {
    minHeight: 52,
    alignSelf: "stretch",
    borderRadius: radius.l,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[5],
  },
  outline: { borderWidth: 1, borderColor: c.border },
  primaryInner: { flexDirection: "row", alignItems: "center", gap: space[2] },
  disabled: { opacity: 0.55 },
  primaryLabel: { ...type.button },
  textAction: { minHeight: MIN_TOUCH, justifyContent: "center", alignSelf: "stretch" },
  textActionLabel: { ...type.bodySmall, color: c.secondary, fontFamily: "Inter_700Bold" },
  notice: { borderRadius: radius.m, paddingHorizontal: space[4], paddingVertical: space[3] },
  noticeText: { ...type.bodySmall },
});
