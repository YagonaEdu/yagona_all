// Building blocks shared by the owner's cabinet screens. Everything here is
// made of the student app's components (components/ui.js) and theme tokens.
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, Text, View } from "react-native";
import { motionOff } from "../components/motion";
import { centerColor } from "../components/CentersSheet";
import { BottomSheet, Card, EmptyState, Field, IconTile, PrimaryButton, Skeleton } from "../components/ui";
import { initials } from "../home/formatters";
import { errorText, roleLabel } from "./format";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";
import { useOwner } from "./OwnerProvider";

export * from "./format";

export function ErrorState({ error, onRetry }) {
  const styles = useStyles(makeStyles);
  const { t } = useLanguage();
  const { title, body } = errorText(t, error);
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <IconTile icon={error?.status === 403 ? "lock-closed-outline" : "cloud-offline-outline"} tone="red" size={56} />
      <Text style={styles.errorTitle}>{title}</Text>
      <Text style={styles.errorBody}>{body}</Text>
      {error?.status === 403 ? null : <PrimaryButton title={t("tryAgain")} onPress={onRetry} icon="refresh" />}
    </View>
  );
}

// Loading skeletons → error with retry → empty state → content.
export function QueryState({
  query,
  empty,
  emptyIcon = "file-tray-outline",
  emptyTitle,
  emptyBody,
  skeletons = 3,
  height = 72,
  children,
}) {
  const { t } = useLanguage();
  if (query.loading) {
    return (
      <View style={{ gap: space[3] }} accessibilityLabel={t("ownLoading")} accessibilityState={{ busy: true }}>
        {Array.from({ length: skeletons }, (_, i) => (
          <Skeleton key={i} height={height} />
        ))}
      </View>
    );
  }
  if (query.error) return <ErrorState error={query.error} onRetry={query.retry} />;
  if (empty) return <EmptyState icon={emptyIcon} title={emptyTitle} body={emptyBody} />;
  return children;
}

export function StatGrid({ children }) {
  const styles = useStyles(makeStyles);
  return <View style={styles.grid}>{children}</View>;
}

export { BRAND_GRADIENT, BrandPattern } from "../components/BrandPattern";

// Counts up from 0 to `value` (skipped with Reduce Motion); `format` turns the number into text.
export function AnimatedNumber({ value, format = String, duration = 900, style, ...rest }) {
  const target = Number(value) || 0;
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(motionOff() ? target : 0);
  useEffect(() => {
    if (motionOff()) {
      setShown(target);
      return undefined;
    }
    const id = anim.addListener(({ value: v }) => setShown(v));
    Animated.timing(anim, { toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [anim, target, duration]);
  return (
    <Text style={style} accessibilityLabel={format(target)} {...rest}>
      {format(Math.round(shown))}
    </Text>
  );
}

// `value` may be a number (animated, shown through `format`) or ready text.
export function StatTile({ icon, tone = "blue", label, value, format = String, hint, hintTone, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const numeric = typeof value === "number";
  return (
    <Card
      style={styles.stat}
      onPress={onPress}
      accessibilityLabel={[label, numeric ? format(value) : value, hint].filter(Boolean).join(", ")}
    >
      {/* Label first, then the number large: a figure reads like a ledger
          entry, not like one more icon tile. The icon shrinks to a glyph. */}
      <View style={styles.statHead}>
        <Ionicons name={icon} size={15} color={tone === "gray" ? colors.textSecondary : colors[tone] || colors.blue} />
        <Text style={styles.statLabel} numberOfLines={2}>
          {label}
        </Text>
        {onPress ? <Ionicons name="chevron-forward" size={14} color={colors.textMuted} /> : null}
      </View>
      {numeric ? (
        <AnimatedNumber
          value={value}
          format={format}
          style={styles.statValue}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        />
      ) : (
        <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {value}
        </Text>
      )}
      {hint ? (
        <Text style={[styles.statHint, hintTone === "red" && { color: colors.red }]} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </Card>
  );
}

export function SearchField({ value, onChangeText, placeholder }) {
  const { t } = useLanguage();
  return (
    <Field
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder || t("ownSearch")}
      leftIcon="search-outline"
      returnKeyType="search"
    />
  );
}

// Tappable centre name under a screen title; opens the centre / role switcher.
export function CenterSwitcher() {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { membership, memberships } = useOwner();
  const [open, setOpen] = useState(false);
  const several = memberships.length > 1;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${membership?.tenant_name || ""}. ${t("ownSwitchCenter")}`}
        hitSlop={6}
        style={({ pressed }) => [styles.switcher, pressed && styles.pressed]}
      >
        <View style={[styles.switcherLogo, { backgroundColor: colors.blue }]}>
          <Text style={styles.switcherLogoText}>{initials(membership?.tenant_name)}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.switcherName} numberOfLines={1}>
            {membership?.tenant_name}
          </Text>
          <Text style={styles.switcherRole} numberOfLines={1}>
            {roleLabel(t, membership?.role)}
            {several ? ` · ${t("ownCentersCount", { count: memberships.length })}` : ""}
          </Text>
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.textSecondary} />
      </Pressable>
      <CenterSwitchSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function CenterSwitchSheet({ visible, onClose }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { memberships, tenantId, switchMembership, switching } = useOwner();
  const [failed, setFailed] = useState("");

  return (
    <BottomSheet visible={visible} onClose={onClose} title={t("ownCentersTitle")} subtitle={t("ownCentersHint")}>
      <ScrollView contentContainerStyle={styles.sheetList}>
        {failed ? <Text style={styles.sheetError}>{failed}</Text> : null}
        {memberships.map((item, index) => {
          const active = item.tenant_id === tenantId;
          return (
            <Pressable
              key={`${item.tenant_id}-${item.role}`}
              disabled={switching}
              onPress={async () => {
                setFailed("");
                if (active) return onClose();
                try {
                  await switchMembership(item.tenant_id);
                } catch (error) {
                  setFailed(error?.message || t("ownLoadError"));
                }
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: active, busy: switching }}
              accessibilityLabel={`${item.tenant_name}, ${roleLabel(t, item.role)}`}
              style={({ pressed }) => [styles.sheetRow, active && styles.sheetRowOn, pressed && styles.pressed]}
            >
              <View style={[styles.sheetLogo, { backgroundColor: centerColor(colors, index) }]}>
                <Text style={styles.sheetLogoText}>{initials(item.tenant_name)}</Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.sheetName} numberOfLines={1}>
                  {item.tenant_name}
                </Text>
                <Text style={styles.sheetMeta}>
                  {roleLabel(t, item.role)} · {active ? t("centerActive") : t("tapToSwitch")}
                </Text>
              </View>
              {active ? (
                <View style={styles.check}>
                  <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
                </View>
              ) : switching ? (
                <ActivityIndicator color={colors.blue} />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

// Initials on a soft brand tint: calmer than the solid avatar for long lists.
export function SoftAvatar({ name, size = 44, tone = "blue" }) {
  const { colors } = useTheme();
  const bg = tone === "teal" ? colors.softTeal : tone === "gray" ? colors.softGray : colors.softBlue;
  const fg = tone === "teal" ? colors.teal : tone === "gray" ? colors.textSecondary : colors.secondary;
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: fg, fontFamily: "Inter_600SemiBold", fontSize: size * 0.36 }}>{initials(name)}</Text>
    </View>
  );
}

// One row of a list card: avatar or icon, two lines of text, optional trailing
// content, and a hairline divider to the next row.
export function ListItem({ leading, title, subtitle, meta, trailing, onPress, last, accessibilityLabel }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const body = (
    <>
      {leading}
      <View style={styles.flex}>
        <Text style={styles.itemTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.itemSub} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? <View style={styles.itemMeta}>{meta}</View> : null}
      </View>
      {trailing !== undefined ? trailing : onPress ? <Ionicons name="chevron-forward" size={18} color={colors.textMuted} /> : null}
    </>
  );
  return (
    <View>
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel || title}
          android_ripple={{ color: colors.softGray }}
          style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
        >
          {body}
        </Pressable>
      ) : (
        <View style={styles.item}>{body}</View>
      )}
      {last ? null : <View style={styles.divider} />}
    </View>
  );
}

// Card that holds ListItems edge to edge, with an optional caption on top.
export function ListCard({ caption, children }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.listCard}>
      {caption ? <Text style={styles.listCaption}>{caption}</Text> : null}
      {children}
    </View>
  );
}

// Small round call button for list rows.
export function CallButton({ label, onPress }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.call, pressed && styles.itemPressed]}
    >
      <Ionicons name="call-outline" size={18} color={colors.teal} />
    </Pressable>
  );
}

// Key–value line on detail screens.
export function InfoRow({ label, value, last }) {
  const styles = useStyles(makeStyles);
  if (value == null || value === "") return null;
  return (
    <View style={[styles.info, !last && styles.infoGap]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} selectable>
        {value}
      </Text>
    </View>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },
  error: { alignItems: "center", gap: space[3], paddingVertical: space[8] },
  errorTitle: { ...type.h3, color: c.textPrimary, textAlign: "center" },
  errorBody: { ...type.bodySmall, color: c.textSecondary, textAlign: "center", paddingHorizontal: space[4] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  stat: { flexGrow: 1, flexBasis: "45%", gap: space[1], minHeight: 112, justifyContent: "space-between" },
  statHead: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  statValue: { fontSize: 24, lineHeight: 30, fontFamily: "Inter_700Bold", color: c.textPrimary, fontVariant: ["tabular-nums"], letterSpacing: -0.3, marginTop: space[2] },
  statLabel: { ...type.caption, flex: 1, fontSize: 13, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
  statHint: { ...type.caption, color: c.teal },
  switcher: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
    padding: space[3],
    borderRadius: radius.xl,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  switcherLogo: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  switcherLogoText: { color: c.onPrimary, fontFamily: "Inter_700Bold", fontSize: 14 },
  switcherName: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  switcherRole: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary },
  sheetList: { gap: space[3], paddingBottom: space[3] },
  sheetError: { ...type.bodySmall, color: c.error },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    minHeight: 72,
    borderRadius: radius.xl,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
  },
  sheetRowOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  sheetLogo: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  sheetLogoText: { color: c.onPrimary, fontFamily: "Inter_700Bold", fontSize: 16 },
  sheetName: { ...type.body, fontFamily: "Inter_700Bold", color: c.textPrimary },
  sheetMeta: { ...type.caption, fontFamily: "Inter_400Regular", fontSize: 13, color: c.textSecondary, marginTop: 2 },
  check: { width: 26, height: 26, borderRadius: 13, backgroundColor: c.blue, alignItems: "center", justifyContent: "center" },
  listCard: {
    backgroundColor: c.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden",
  },
  listCaption: {
    ...type.caption,
    color: c.textSecondary,
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[1],
  },
  item: { flexDirection: "row", alignItems: "center", gap: space[3], minHeight: 64, paddingHorizontal: space[4], paddingVertical: space[3] },
  itemPressed: { backgroundColor: c.softGray },
  itemTitle: { ...type.body, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
  itemSub: { ...type.bodySmall, color: c.textSecondary },
  itemMeta: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[1] },
  divider: { height: 1, backgroundColor: c.border, marginLeft: space[4] + 44 + space[3] },
  call: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center",
  },
  info: { gap: 2 },
  infoGap: { marginBottom: space[3] },
  infoLabel: { ...type.caption, color: c.textSecondary },
  infoValue: { ...type.body, color: c.textPrimary },
});
