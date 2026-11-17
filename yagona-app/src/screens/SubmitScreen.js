import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Card, EmptyState, Field, Notice, PrimaryButton, Screen } from "../components/ui";
import { useStudy } from "../data/StudyProvider";
import { showToast } from "../components/Toast";
import { expectLeave, GuardNotice, PASTE_JUMP, useExamGuard } from "../components/examGuard";
import { useLanguage } from "../i18n/LanguageContext";
import { radius, space, type, useStyles, useTheme } from "../theme";

// Submission with the notebook scanner: the student photographs pages with the
// camera (or picks them from the gallery) and can add a text answer.
export default function SubmitScreen({ navigation, route }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { assignments, submitAssignment, finishMission } = useStudy();
  const item = assignments.find((row) => row.id === route.params?.id);
  useExamGuard("submit");
  const [pages, setPages] = useState([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  async function addPage(fromCamera) {
    setError("");
    try {
      expectLeave();
      const permission = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError(t("noPhotoPermission"));
        return;
      }
      const options = { mediaTypes: ["images"], quality: 0.7, allowsEditing: fromCamera };
      expectLeave();
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true });
      if (!result.canceled) setPages((prev) => [...prev, ...result.assets.map((asset) => asset.uri)]);
    } catch {
      setError(t("photoFailed"));
    }
  }

  if (!item) {
    return (
      <Screen title={t("submitAssignment")} onBack={navigation.goBack}>
        <EmptyState icon="document-outline" title={t("assignmentNotFound")} />
      </Screen>
    );
  }

  if (done) {
    return (
      <Screen title={t("submitAssignment")} onBack={() => navigation.pop(2)}>
        <EmptyState icon="checkmark-circle-outline" title={t("submitted")} body={t("submittedHint")} />
        <PrimaryButton title={t("done")} onPress={() => navigation.pop(2)} />
      </Screen>
    );
  }

  const ready = pages.length > 0 || text.trim().length > 0;

  return (
    <Screen
      title={t("submitAssignment")}
      onBack={navigation.goBack}
      footer={
        <PrimaryButton
          title={t("send")}
          icon="send-outline"
          disabled={!ready || sending}
          busy={sending}
          onPress={async () => {
            setError("");
            setSending(true);
            try {
              await submitAssignment(item.id, { pages, text });
            } catch (err) {
              setError(err.message === "NETWORK_TIMEOUT" ? t("noConnection") : err.message);
              return;
            } finally {
              setSending(false);
            }
            if (item.mission) {
              finishMission(item.id, item.mission.steps.length);
              navigation.replace("MissionDone", { id: item.id });
            } else {
              setDone(true);
            }
          }}
        />
      }
    >
      <GuardNotice />
      <Text style={styles.title}>{item.title}</Text>

      <Pressable
        onPress={() => addPage(true)}
        accessibilityRole="button"
        style={({ pressed }) => [styles.scanner, pressed && styles.pressed]}
      >
        <View style={styles.frame}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
          <Ionicons name="scan-outline" size={44} color="#FFFFFF" />
        </View>
        <Text style={styles.scanTitle}>{t("scanNotebook")}</Text>
        <Text style={styles.scanSub}>{t("scanHint")}</Text>
      </Pressable>

      <View style={styles.row}>
        <View style={styles.flex}>
          <PrimaryButton title={t("camera")} icon="camera-outline" variant="outline" onPress={() => addPage(true)} />
        </View>
        <View style={styles.flex}>
          <PrimaryButton title={t("gallery")} icon="images-outline" variant="outline" onPress={() => addPage(false)} />
        </View>
      </View>
      <Notice>{error}</Notice>

      {pages.length ? (
        <Card style={styles.gap}>
          <Text style={styles.cardTitle}>{t("pagesCount", { count: pages.length })}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
            {pages.map((uri, index) => (
              <View key={uri} style={styles.thumbWrap}>
                <Image source={{ uri }} style={styles.thumb} />
                <Pressable hitSlop={12}
                  onPress={() => setPages((prev) => prev.filter((_, i) => i !== index))}
                  accessibilityRole="button"
                  accessibilityLabel={t("remove")}
                  style={styles.remove}
                >
                  <Ionicons name="close" size={14} color={colors.onPrimary} />
                </Pressable>
                <Text style={styles.pageNum}>{index + 1}</Text>
              </View>
            ))}
          </ScrollView>
        </Card>
      ) : null}

      <Field
        label={t("textAnswer")}
        value={text}
        onChangeText={(next) => {
          // A whole ready answer appearing at once is a paste: keep the old text.
          if (next.length - text.length > PASTE_JUMP) {
            showToast(t("guardNoPaste"), "error");
            return;
          }
          setText(next);
        }}
        placeholder={t("textAnswerHint")}
        multiline
        noPaste
      />
      {item.source === "homework" ? null : <Notice tone="info">{t("submitLocalNote")}</Notice>}
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  row: { flexDirection: "row", gap: space[3] },
  gap: { gap: space[3] },
  title: { ...type.h2, color: c.textPrimary },
  scanner: {
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[6],
    borderRadius: radius.xxl,
    backgroundColor: c.brandSurface,
  },
  frame: { width: 120, height: 150, alignItems: "center", justifyContent: "center", marginBottom: space[2] },
  corner: { position: "absolute", width: 28, height: 28, borderColor: c.teal },
  tl: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  tr: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  br: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  scanTitle: { ...type.h3, color: "#FFFFFF" },
  scanSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.8)", textAlign: "center", paddingHorizontal: space[6] },
  cardTitle: { ...type.h3, color: c.textPrimary },
  thumbs: { gap: space[3] },
  thumbWrap: { width: 84 },
  thumb: { width: 84, height: 112, borderRadius: radius.m, backgroundColor: c.skeleton },
  remove: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(11,19,48,0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
  pageNum: { textAlign: "center", marginTop: 4, fontSize: 12, fontFamily: "Inter_600SemiBold", color: c.textSecondary },
});
