import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "../api";
import { Mascot } from "../components/Mascot";
import { BottomSheet } from "../components/ui";
import MathRich, { latexToText } from "../components/MathRich";
import { gradients } from "../gradients";
import { useLanguage } from "../i18n/LanguageContext";
import { useLayout } from "../layout";
import { useSession } from "../navigation/session";
import { radius, space, type, useStyles, useTheme } from "../theme";

/* Yagona AI: the student's personal tutor. Chats are saved on the server (GET /ai/tutor/chats),
   like in other AI apps — the same chats on the site and in the app. Each question goes to
   POST /ai/tutor with the chat id; the server keeps the history. */

const LINK_TARGETS = {
  homework: ["Study", { section: "assignments" }],
  vocab: ["Vocab"],
  exam: ["Practice"],
  math: ["Study"],
  schedule: ["Schedule"],
};

// Which message explains a failed request (keys in i18n/tutor.js).
function errorKey(error) {
  if (error?.message === "NETWORK_TIMEOUT") return "tutorErrNetwork";
  const status = error?.status;
  if (status === 404) return "tutorErrNoAi";
  if (status === 401 || status === 403) return "tutorErrAuth";
  if (status === 429) return "tutorErrLimit";
  if (status === 503) return "tutorErrBusy";
  return "tutorError";
}

function chatDate(value, language) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date().toDateString() === date.toDateString();
  return today
    ? date.toLocaleTimeString(language || "uz", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString(language || "uz", { day: "numeric", month: "short" });
}

export default function TutorScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t, language } = useLanguage();
  const { session } = useSession();
  const { column } = useLayout();
  const scrollRef = useRef(null);
  const [intro, setIntro] = useState(null);
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [link, setLink] = useState("none");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [demo, setDemo] = useState(false);
  const [chats, setChats] = useState([]);
  const [chatId, setChatId] = useState(null);
  const [listOpen, setListOpen] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [photo, setPhoto] = useState(null); // { uri, name, mimeType } waiting to be sent
  const [pickerOpen, setPickerOpen] = useState(false);

  async function pickPhoto(fromCamera) {
    setPickerOpen(false);
    try {
      const permission = fromCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setFailed("tutorNoPhotoPermission");
        return;
      }
      const options = { mediaTypes: ["images"], quality: 0.7 };
      const result = fromCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const type = asset.mimeType || "image/jpeg";
      setPhoto({
        uri: asset.uri,
        mimeType: type,
        name: asset.fileName || `photo.${type.includes("png") ? "png" : "jpg"}`,
      });
      setFailed(false);
    } catch {
      setFailed("tutorPhotoFailed");
    }
  }

  // Greeting and starter questions: built from the student's data, no AI quota spent.
  useEffect(() => {
    let cancelled = false;
    api
      .get(`/ai/tutor?language=${language || "uz"}`)
      .then((data) => {
        if (cancelled || !data?.greeting) return;
        setIntro(data);
        setDemo(Boolean(data.demo));
        setFailed(false);
      })
      .catch((error) => {
        // Show why right away (e.g. the server is an old build without AI Ustoz).
        if (!cancelled) setFailed(errorKey(error));
      });
    return () => {
      cancelled = true;
    };
  }, [language, session]);

  // Saved chats: reloaded each time the tab is opened (a chat may come from the website).
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get("/ai/tutor/chats")
        .then((data) => {
          if (!cancelled) setChats(Array.isArray(data?.results) ? data.results : []);
        })
        .catch(() => {});
    load();
    const unsubscribe = navigation?.addListener?.("focus", load);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [navigation, session]);

  useEffect(() => {
    const id = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 60);
    return () => clearTimeout(id);
  }, [messages, busy]);

  const ask = useCallback(
    async (text, base = messages, attached = null) => {
      const question = String(text || "").trim() || (attached ? t("tutorAnalyseFile") : "");
      if (!question || busy) return;
      const next = [
        ...base,
        {
          role: "user",
          text: question,
          ...(attached ? { attachment: { name: attached.name, kind: "image", preview: attached.uri }, upload: attached } : {}),
        },
      ];
      setMessages(next);
      setDraft("");
      setSuggestions([]);
      setLink("none");
      setFailed(false);
      setBusy(true);
      try {
        let body;
        if (attached) {
          // The photo goes as multipart; the server reads it once and keeps only its name.
          body = new FormData();
          if (Platform.OS === "web") {
            body.append("file", await (await fetch(attached.uri)).blob(), attached.name);
          } else {
            body.append("file", { uri: attached.uri, name: attached.name, type: attached.mimeType });
          }
          body.append("text", question);
          body.append("language", language || "uz");
          if (chatId) body.append("chat", chatId);
        } else {
          // The server keeps the chat's history: only the new question is sent.
          body = { messages: [{ role: "user", text: question }], chat: chatId, language: language || "uz" };
        }
        const data = await api.post("/ai/tutor", body, { timeout: 90000 });
        const reply = data?.reply || t("tutorError");
        setMessages([...next, { role: "assistant", text: reply, lab: Array.isArray(data?.lab) ? data.lab : [] }]);
        setSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
        setLink(data?.link || "none");
        setDemo(Boolean(data?.demo));
        if (data?.chat?.id) {
          setChatId(data.chat.id);
          setChats((list) => [data.chat, ...list.filter((chat) => chat.id !== data.chat.id)]);
        }
      } catch (error) {
        setFailed(errorKey(error));
      } finally {
        setBusy(false);
      }
    },
    [busy, chatId, language, messages, t],
  );

  function retry() {
    const last = messages[messages.length - 1];
    if (last?.role !== "user") return;
    ask(last.text, messages.slice(0, -1), last.upload || null);
  }

  function send() {
    if (busy || (!draft.trim() && !photo)) return;
    ask(draft, messages, photo);
    setPhoto(null);
  }

  function reset() {
    setChatId(null);
    setMessages([]);
    setSuggestions([]);
    setLink("none");
    setFailed(false);
    setListOpen(false);
  }

  async function openChat(id) {
    setListOpen(false);
    setConfirmId(null);
    if (id === chatId || busy) return;
    setFailed(false);
    setSuggestions([]);
    setLink("none");
    try {
      const data = await api.get(`/ai/tutor/chats/${id}`);
      setChatId(id);
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
    } catch (error) {
      setFailed(errorKey(error));
    }
  }

  async function deleteChat(id) {
    setConfirmId(null);
    try {
      await api.delete(`/ai/tutor/chats/${id}`);
      setChats((list) => list.filter((chat) => chat.id !== id));
      if (id === chatId) reset();
    } catch (error) {
      setFailed(errorKey(error));
    }
  }

  const chips = messages.length ? suggestions : intro?.suggestions || [];
  const target = LINK_TARGETS[link];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={[styles.hero, column]}>
        <View style={styles.heroCard}>
          <Mascot size={58} mood={busy ? "cheer" : "happy"} />
          <View style={styles.flex}>
            <View style={styles.titleRow}>
              <Text style={styles.heroTitle}>{t("tutorTitle")}</Text>
              {demo ? (
                <View style={styles.demo}>
                  <Text style={styles.demoText}>{t("tutorDemo")}</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.heroSub}>{t("tutorSubtitle")}</Text>
          </View>
          <Pressable
            onPress={() => setListOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t("tutorChats")}
            style={styles.newBtn}
          >
            <Ionicons name="chatbubbles-outline" size={18} color="#fff" />
          </Pressable>
          {messages.length ? (
            <Pressable onPress={reset} accessibilityRole="button" accessibilityLabel={t("tutorNew")} style={styles.newBtn}>
              <Ionicons name="add" size={20} color="#fff" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[styles.chat, column]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {intro ? (
            <Bubble role="assistant" text={intro.greeting} styles={styles} colors={colors} />
          ) : null}
          {/* Saved chats right on the start screen, so they are easy to find again. */}
          {!messages.length && !busy && chats.length ? (
            <View style={styles.recent}>
              <View style={styles.recentHead}>
                <Text style={styles.recentTitle}>{t("tutorRecent")}</Text>
                {chats.length > 3 ? (
                  <Pressable onPress={() => setListOpen(true)} accessibilityRole="button">
                    <Text style={styles.recentAll}>{t("tutorAllChats", { count: chats.length })}</Text>
                  </Pressable>
                ) : null}
              </View>
              {chats.slice(0, 3).map((chat) => (
                <Pressable
                  key={chat.id}
                  onPress={() => openChat(chat.id)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.recentRow, pressed && styles.recentRowOn]}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.blue} />
                  <View style={styles.flex}>
                    <Text style={styles.chatTitle} numberOfLines={1}>
                      {chat.title || t("tutorNew")}
                    </Text>
                    <Text style={styles.chatMeta} numberOfLines={1}>
                      {chatDate(chat.updated_at, language)} · {latexToText(chat.preview || "").replace(/\*\*/g, "")}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          ) : null}

          {messages.map((item, index) => (
            <Bubble key={`${index}-${item.role}`} role={item.role} text={item.text} lab={item.lab} attachment={item.attachment} styles={styles} colors={colors} />
          ))}

          {busy ? (
            <View style={[styles.row, styles.rowLeft]}>
              <View style={styles.avatar}>
                <Ionicons name="sparkles" size={14} color="#fff" />
              </View>
              <View style={[styles.bubble, styles.bubbleAi, styles.typing]}>
                <ActivityIndicator size="small" color={colors.blue} />
                <Text style={styles.typingText}>{t("tutorTyping")}</Text>
              </View>
            </View>
          ) : null}

          {failed ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{t(failed === true ? "tutorError" : failed)}</Text>
              <Pressable onPress={retry} accessibilityRole="button" style={styles.retry}>
                <Ionicons name="refresh" size={16} color={colors.blue} />
                <Text style={styles.retryText}>{t("tutorRetry")}</Text>
              </Pressable>
            </View>
          ) : null}

          {!busy && target ? (
            <Pressable
              onPress={() => navigation.navigate(...target)}
              accessibilityRole="button"
              style={styles.goBtn}
            >
              <Ionicons name="arrow-forward-circle" size={18} color={colors.teal} />
              <Text style={styles.goText}>{t("tutorGo")}</Text>
            </Pressable>
          ) : null}

          {!busy && chips.length && !messages.length ? (
            // Start screen: ready questions as cards, the icon in its own badge, centred.
            <View style={styles.starters}>
              {chips.map((chip) => (
                <Pressable
                  key={chip}
                  onPress={() => ask(chip)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.starter, pressed && styles.starterOn]}
                >
                  <View style={styles.starterIcon}>
                    <Ionicons name="sparkles" size={16} color={colors.blue} />
                  </View>
                  <Text style={styles.starterText}>{chip}</Text>
                  <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
                </Pressable>
              ))}
            </View>
          ) : !busy && chips.length ? (
            <View style={styles.chips}>
              {chips.map((chip) => (
                <Pressable key={chip} onPress={() => ask(chip)} accessibilityRole="button" style={styles.chip}>
                  <Ionicons name="sparkles-outline" size={14} color={colors.blue} />
                  <Text style={styles.chipText}>{chip}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.inputDock}>
          {photo ? (
            <View style={[styles.attached, column]}>
              <Image source={{ uri: photo.uri }} style={styles.attachedThumb} />
              <Text style={styles.attachedName} numberOfLines={1}>
                {photo.name}
              </Text>
              <Pressable
                onPress={() => setPhoto(null)}
                accessibilityRole="button"
                accessibilityLabel={t("tutorRemovePhoto")}
                hitSlop={8}
                style={styles.attachedX}
              >
                <Ionicons name="close" size={18} color={colors.textPrimary} />
              </Pressable>
            </View>
          ) : null}
          <View style={[styles.inputBar, column]}>
            <Pressable
              onPress={() => setPickerOpen(true)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t("tutorAttach")}
              hitSlop={6}
              style={[styles.clip, busy && styles.sendOff]}
            >
              <Ionicons name="camera-outline" size={22} color={colors.textPrimary} />
            </Pressable>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={photo ? t("tutorPhotoPlaceholder") : t("tutorPlaceholder")}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
              multiline
              maxLength={1000}
              onSubmitEditing={send}
              onKeyPress={(event) => {
                // Web: Enter sends, Shift+Enter makes a new line.
                if (Platform.OS === "web" && event.nativeEvent.key === "Enter" && !event.nativeEvent.shiftKey) {
                  event.preventDefault?.();
                  send();
                }
              }}
              blurOnSubmit={false}
              accessibilityLabel={t("tutorPlaceholder")}
            />
            <Pressable
              onPress={send}
              disabled={(!draft.trim() && !photo) || busy}
              accessibilityRole="button"
              accessibilityLabel={t("tutorSend")}
              style={[styles.send, ((!draft.trim() && !photo) || busy) && styles.sendOff]}
            >
              <Ionicons name="arrow-up" size={22} color="#fff" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      <BottomSheet visible={pickerOpen} onClose={() => setPickerOpen(false)} title={t("tutorAttach")} subtitle={t("tutorAttachHint")}>
        <View style={styles.pickRow}>
          <Pressable onPress={() => pickPhoto(true)} accessibilityRole="button" style={styles.pickBtn}>
            <Ionicons name="camera" size={26} color={colors.blue} />
            <Text style={styles.pickText}>{t("tutorCamera")}</Text>
          </Pressable>
          <Pressable onPress={() => pickPhoto(false)} accessibilityRole="button" style={styles.pickBtn}>
            <Ionicons name="images" size={26} color={colors.blue} />
            <Text style={styles.pickText}>{t("tutorGallery")}</Text>
          </Pressable>
        </View>
      </BottomSheet>

      <BottomSheet visible={listOpen} onClose={() => setListOpen(false)} title={t("tutorChats")}>
        <Pressable onPress={reset} accessibilityRole="button" style={styles.sheetNew}>
          <Ionicons name="add-circle" size={20} color="#fff" />
          <Text style={styles.sheetNewText}>{t("tutorNew")}</Text>
        </Pressable>
        <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListBody}>
          {!chats.length ? <Text style={styles.sheetEmpty}>{t("tutorNoChats")}</Text> : null}
          {chats.map((chat) => (
            <View key={chat.id} style={[styles.chatRow, chat.id === chatId && styles.chatRowOn]}>
              <Pressable onPress={() => openChat(chat.id)} accessibilityRole="button" style={styles.flex}>
                <Text style={styles.chatTitle} numberOfLines={1}>
                  {chat.title || t("tutorNew")}
                </Text>
                <Text style={styles.chatMeta} numberOfLines={1}>
                  {chatDate(chat.updated_at, language)} · {latexToText(chat.preview || "").replace(/\*\*/g, "")}
                </Text>
              </Pressable>
              {confirmId === chat.id ? (
                <Pressable onPress={() => deleteChat(chat.id)} accessibilityRole="button" style={styles.chatDelOn}>
                  <Text style={styles.chatDelText}>{t("tutorDeleteAsk")}</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setConfirmId(chat.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t("tutorDelete")}
                  style={styles.chatDel}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                </Pressable>
              )}
            </View>
          ))}
        </ScrollView>
      </BottomSheet>
    </SafeAreaView>
  );
}

function Bubble({ role, text, lab, attachment, styles }) {
  const theme = useTheme();
  const rich = useStyles(makeRichStyles);
  const mine = role === "user";
  if (mine) {
    return (
      <View style={[styles.row, styles.rowRight]}>
        <View style={styles.meCol}>
          {attachment?.preview ? (
            <Image source={{ uri: attachment.preview }} style={styles.sentPhoto} accessibilityLabel={attachment.name} />
          ) : attachment ? (
            <View style={styles.sentFile}>
              <Ionicons name="attach" size={16} color={theme.colors.textPrimary} />
              <Text style={styles.sentFileText} numberOfLines={1}>
                {attachment.name}
              </Text>
            </View>
          ) : null}
          <View style={[styles.bubble, styles.bubbleMe]}>
            <Text style={styles.textMe} selectable>
              {text}
            </Text>
          </View>
        </View>
      </View>
    );
  }
  // Yagona AI: no bubble, like a chat assistant; Markdown + formulas + Yagona Lab card.
  return (
    <View style={[styles.row, styles.rowLeft]}>
      <View style={styles.avatar}>
        <Ionicons name="sparkles" size={14} color="#fff" />
      </View>
      <View style={styles.aiBody}>
        <MathRich text={text} styles={rich} />
        {lab?.length ? (
          <View style={styles.lab}>
            <View style={styles.labHead}>
              <View style={styles.labIcon}>
                <Ionicons name="flask" size={12} color="#fff" />
              </View>
              <Text style={styles.labTitle}>Yagona Lab</Text>
            </View>
            {lab.map((item, index) => (
              <View key={`${index}-${item.input}`} style={styles.labItem}>
                <Text style={styles.labInput}>{latexToText(item.input)}</Text>
                <Text style={styles.labArrow}>→</Text>
                <Text style={styles.labResult}>{latexToText(item.result)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

// Markdown + formula styles for MathRich (its own sheet: StyleSheet needs flat entries).
const makeRichStyles = (c) => ({
  wrap: { gap: space[2] },
  block: { gap: 6 },
  text: { ...type.body, fontSize: 15, lineHeight: 23, color: c.textPrimary },
  bold: { fontFamily: "Inter_700Bold" },
  math: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontStyle: "italic",
    color: c.blue,
    backgroundColor: c.softBlue,
  },
  display: {
    alignSelf: "stretch",
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.m,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    alignItems: "center",
  },
  displayText: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontStyle: "italic",
    fontSize: 18,
    color: c.textPrimary,
  },
  code: {
    alignSelf: "stretch",
    borderRadius: radius.m,
    backgroundColor: "#0f1b33",
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  codeText: {
    fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
    fontSize: 12.5,
    lineHeight: 19,
    color: "#e6edf7",
  },
  item: { flexDirection: "row", gap: 8 },
  marker: { ...type.body, fontSize: 15, lineHeight: 23, color: c.blue, fontFamily: "Inter_700Bold", minWidth: 16 },
  itemBody: { flex: 1 },
});

const makeStyles = (c) => ({
  aiBody: { flex: 1, gap: space[2], paddingTop: 2 },
  lab: {
    gap: 6,
    padding: space[3],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.teal,
    backgroundColor: c.softTeal,
  },
  labHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  labIcon: {
    width: 20,
    height: 20,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.teal,
  },
  labTitle: { ...type.caption, color: c.teal, fontFamily: "Inter_700Bold" },
  labItem: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  labInput: { fontFamily: Platform.OS === "ios" ? "Georgia" : "serif", fontStyle: "italic", fontSize: 15, color: c.textPrimary },
  labArrow: { color: c.textMuted, fontFamily: "Inter_700Bold" },
  labResult: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontStyle: "italic",
    fontSize: 15,
    color: c.teal,
    backgroundColor: c.surface,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1 },
  hero: { paddingTop: space[2], paddingBottom: space[2] },
  heroCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    padding: space[4],
    borderRadius: radius.xxl,
    backgroundColor: c.brandSurface,
    backgroundImage: gradients.night,
    overflow: "hidden",
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  heroTitle: { ...type.h2, color: "#fff" },
  heroSub: { ...type.bodySmall, color: "rgba(255,255,255,0.8)", marginTop: 2 },
  demo: { backgroundColor: c.amber, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  demoText: { fontSize: 10, fontFamily: "Inter_700Bold", color: c.navy },
  clip: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  attached: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginBottom: space[2],
    padding: space[2],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  attachedThumb: { width: 44, height: 44, borderRadius: radius.m },
  attachedName: { ...type.caption, flex: 1, color: c.textPrimary },
  attachedX: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.background },
  pickRow: { flexDirection: "row", gap: space[3], paddingBottom: space[2] },
  pickBtn: {
    flex: 1,
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[5],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  pickText: { ...type.body, color: c.textPrimary, fontWeight: "700" },
  meCol: { alignItems: "flex-end", gap: 6, maxWidth: "100%" },
  sentPhoto: { width: 200, height: 200, borderRadius: 16, borderWidth: 1, borderColor: c.border },
  sentFile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: 240,
    paddingHorizontal: space[3],
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  sentFileText: { ...type.caption, color: c.textPrimary, flexShrink: 1 },
  newBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  sheetNew: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    marginHorizontal: space[4],
    marginBottom: space[3],
    paddingVertical: space[3],
    borderRadius: radius.m,
    backgroundColor: c.blue,
  },
  sheetNewText: { ...type.body, color: "#fff", fontWeight: "800" },
  sheetList: { maxHeight: 420 },
  sheetListBody: { paddingHorizontal: space[4], paddingBottom: space[4], gap: space[1] },
  sheetEmpty: { ...type.bodySmall, color: c.textMuted, textAlign: "center", paddingVertical: space[4] },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.m,
  },
  chatRowOn: { backgroundColor: c.softBlue },
  recent: { gap: space[2], marginLeft: 40 },
  recentHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  recentTitle: { ...type.caption, color: c.textSecondary, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 },
  recentAll: { ...type.caption, color: c.blue, fontWeight: "800" },
  recentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[3],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  recentRowOn: { backgroundColor: c.softBlue },
  chatTitle: { ...type.body, color: c.textPrimary, fontWeight: "700" },
  chatMeta: { ...type.caption, color: c.textSecondary, marginTop: 2 },
  chatDel: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  chatDelOn: { paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: radius.m, backgroundColor: c.softRed },
  chatDelText: { ...type.caption, color: c.red, fontWeight: "800" },
  chat: { paddingTop: space[2], paddingBottom: space[4], gap: space[3] },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  rowLeft: { justifyContent: "flex-start", paddingRight: space[8] },
  rowRight: { justifyContent: "flex-end", paddingLeft: space[10] },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.violet,
    backgroundImage: gradients.hero,
  },
  bubble: { paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: 20, maxWidth: "100%" },
  bubbleAi: { backgroundColor: c.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: c.border },
  bubbleMe: { backgroundColor: c.blue, borderBottomRightRadius: 6 },
  textAi: { ...type.bodySmall, color: c.textPrimary, lineHeight: 21 },
  textMe: { ...type.bodySmall, color: "#fff", lineHeight: 21 },
  typing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  typingText: { ...type.caption, color: c.textSecondary },
  context: {
    marginLeft: 36,
    padding: space[3],
    borderRadius: radius.l,
    backgroundColor: c.softBlue,
    gap: 4,
  },
  contextText: { ...type.caption, color: c.textPrimary },
  contextHint: { ...type.caption, color: c.teal },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginLeft: 36 },
  starters: { gap: space[2], marginLeft: 36 },
  starter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: 56,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.l,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  starterOn: { backgroundColor: c.softBlue, borderColor: c.blue },
  starterIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.softBlue,
  },
  starterText: { ...type.bodySmall, flex: 1, color: c.textPrimary, fontWeight: "600" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: space[3],
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.blue,
    backgroundColor: c.surface,
    maxWidth: "100%",
  },
  chipText: { ...type.caption, color: c.blue, flexShrink: 1 },
  goBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginLeft: 36,
    paddingHorizontal: space[3],
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: c.softTeal,
  },
  goText: { ...type.caption, color: c.teal, fontFamily: "Inter_700Bold" },
  errorBox: {
    marginLeft: 36,
    padding: space[3],
    borderRadius: radius.l,
    backgroundColor: c.softRed,
    gap: space[2],
  },
  errorText: { ...type.caption, color: c.red },
  retry: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  retryText: { ...type.caption, color: c.blue, fontFamily: "Inter_700Bold" },
  inputDock: {
    borderTopWidth: 1,
    borderTopColor: c.border,
    backgroundColor: c.background,
    paddingVertical: space[2],
  },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    paddingHorizontal: space[4],
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: 23,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    color: c.textPrimary,
    ...type.bodySmall,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.blue,
    backgroundImage: gradients.hero,
  },
  sendOff: { opacity: 0.45 },
});
