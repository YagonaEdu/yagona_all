import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { api } from "../../api";
import { BottomSheet, Notice } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../../theme";
import { errorText } from "../format";

// Moves one lead to another stage of the CRM funnel.
// `lead` null = closed; `stages` are already sorted by position.
export default function LeadStageSheet({ lead, stages, onClose, onSaved }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const [saving, setSaving] = useState(null);
  const [failure, setFailure] = useState("");

  useEffect(() => {
    setSaving(null);
    setFailure("");
  }, [lead?.id]);

  async function choose(stage) {
    if (!lead || saving) return;
    if (String(stage.id) === String(lead.stage)) return onClose();
    setSaving(stage.id);
    setFailure("");
    try {
      await api.patch(`/leads/${encodeURIComponent(lead.id)}`, { stage: stage.id });
      toast(t("ownStageSaved", { stage: stage.name }));
      onSaved?.();
      onClose();
    } catch (err) {
      const text = errorText(t, err);
      setFailure(err?.status === 400 ? err.message : `${text.title}. ${text.body}`);
    } finally {
      setSaving(null);
    }
  }

  return (
    <BottomSheet
      visible={Boolean(lead)}
      onClose={saving ? () => {} : onClose}
      title={t("ownChangeStage")}
      subtitle={lead?.full_name}
    >
      <ScrollView contentContainerStyle={styles.list}>
        <Notice>{failure}</Notice>
        {stages.map((stage) => {
          const current = String(stage.id) === String(lead?.stage);
          const tone = stage.is_won ? colors.teal : stage.is_lost ? colors.textSecondary : colors.blue;
          return (
            <Pressable
              key={stage.id}
              onPress={() => choose(stage)}
              disabled={Boolean(saving)}
              accessibilityRole="radio"
              accessibilityState={{ checked: current, busy: saving === stage.id }}
              accessibilityLabel={stage.name}
              style={({ pressed }) => [styles.row, current && styles.rowOn, pressed && styles.pressed]}
            >
              <View style={[styles.dot, { backgroundColor: tone }]} />
              <Text style={styles.name} numberOfLines={1}>
                {stage.name}
              </Text>
              {saving === stage.id ? (
                <ActivityIndicator color={colors.blue} />
              ) : current ? (
                <Ionicons name="checkmark-circle" size={22} color={colors.blue} />
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </BottomSheet>
  );
}

const makeStyles = (c) => ({
  list: { gap: space[2], paddingBottom: space[3] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
    paddingHorizontal: space[4],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  rowOn: { borderColor: c.blue, backgroundColor: c.softBlue },
  pressed: { opacity: 0.75 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { ...type.body, flex: 1, fontFamily: "Inter_600SemiBold", color: c.textPrimary },
});
