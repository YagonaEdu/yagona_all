// The teacher's own profile: photo (/me/photo) or a preset animal, name,
// phone and email (PATCH /me), and position (/staff, only the teacher's own
// "position" field). The password lives under «Безопасность».
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { api, unwrapList } from "../../api";
import { AVATAR_EMOJI, Avatar, Field } from "../../components/ui";
import { PrimaryButton } from "../BrandButton";
import { useToast } from "../../components/Toast";
import { PressableScale } from "../../components/motion";
import { useLanguage } from "../../i18n/LanguageContext";
import { space, type, useStyles, useTheme } from "../../theme";
import { Caption, FormShell } from "../components";
import { useTeacher } from "../TeacherProvider";

export default function ProfileEditScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const { view, refresh } = useTeacher();
  const me = view?.me;
  const [photoUrl, setPhotoUrl] = useState(me?.photo_url || null);
  const [avatar, setAvatar] = useState(me?.avatar || "");
  const [firstName, setFirstName] = useState(me?.first_name || "");
  const [lastName, setLastName] = useState(me?.last_name || "");
  const [phone, setPhone] = useState(me?.phone || "");
  const [email, setEmail] = useState(me?.email || "");
  const [staff, setStaff] = useState(undefined);
  const [position, setPosition] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    api
      .get("/staff?page_size=200")
      .then((payload) => {
        const mine = unwrapList(payload).find((s) => s.user?.id === me?.id) || null;
        setStaff(mine);
        setPosition(mine?.position || "");
      })
      .catch(() => setStaff(null));
  }, [me?.id]);

  const upload = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast(t("noPhotoPermission"), "error");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, allowsEditing: true, aspect: [1, 1] });
      if (result.canceled) return;
      const asset = result.assets[0];
      setBusy("photo");
      const form = new FormData();
      const name = asset.fileName || `photo-${Date.now()}.jpg`;
      if (typeof window !== "undefined" && asset.uri.startsWith("blob:")) {
        form.append("file", await (await fetch(asset.uri)).blob(), name);
      } else {
        form.append("file", { uri: asset.uri, name, type: asset.mimeType || "image/jpeg" });
      }
      const user = await api.post("/me/photo", form, { tenant: false });
      setPhotoUrl(user?.photo_url || asset.uri);
      toast(t("t_photoSaved"), "success");
      refresh();
    } catch (e) {
      toast(e?.message || t("photoFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  const removePhoto = async () => {
    setBusy("photo");
    try {
      await api.delete("/me/photo", { tenant: false });
      setPhotoUrl(null);
      toast(t("t_photoRemoved"), "success");
      refresh();
    } catch (e) {
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  // The server removes the photo when an animal is picked, so the choice is visible at once.
  const pickAvatar = (key) => {
    setAvatar(key === avatar ? "" : key);
    if (key !== avatar) setPhotoUrl(null);
  };

  const save = async () => {
    const next = {};
    if (!firstName.trim()) next.firstName = t("t_needFirstName");
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = t("t_badEmail");
    setErrors(next);
    if (Object.keys(next).length) return;

    // Only what changed goes to the server: email and phone are checked for duplicates there.
    const body = {};
    if (firstName.trim() !== (me?.first_name || "")) body.first_name = firstName.trim();
    if (lastName.trim() !== (me?.last_name || "")) body.last_name = lastName.trim();
    if (phone.trim() !== (me?.phone || "")) body.phone = phone.trim();
    if (email.trim().toLowerCase() !== (me?.email || "").toLowerCase()) body.email = email.trim();
    if (avatar !== (me?.avatar || "")) body.avatar = avatar;

    setBusy("save");
    try {
      if (Object.keys(body).length) await api.patch("/me", body, { tenant: false });
      if (staff && position.trim() !== (staff.position || "")) await api.patch(`/staff/${staff.id}`, { position: position.trim() });
      toast(t("t_saved"), "success");
      refresh();
      navigation.goBack();
    } catch (e) {
      const details = e?.payload?.details || e?.payload || {};
      setErrors({
        email: details.email ? String(details.email) : undefined,
        phone: details.phone ? String(details.phone) : undefined,
      });
      toast(e?.message || t("t_saveFailed"), "error");
    } finally {
      setBusy(null);
    }
  };

  const shownName = [firstName, lastName].filter((x) => x.trim()).join(" ") || me?.name || "";

  return (
    <FormShell
      title={t("t_editProfile")}
      onClose={() => navigation.goBack()}
      footer={<PrimaryButton tone="teal" icon="checkmark" title={t("t_save")} busy={busy === "save"} onPress={save} />}
    >
      <View style={styles.photoBox}>
        <Pressable onPress={upload} disabled={!!busy} accessibilityRole="button" accessibilityLabel={t("t_changePhoto")}>
          <Avatar name={shownName} size={96} uri={photoUrl} avatar={avatar} />
          <View style={styles.camera}>
            <Ionicons name="camera" size={16} color="#FFFFFF" />
          </View>
        </Pressable>
        <Text style={styles.name}>{shownName}</Text>
        <View style={styles.photoActions}>
          <Pressable onPress={upload} disabled={!!busy} accessibilityRole="button">
            <Text style={[styles.link, { color: colors.teal }]}>{busy === "photo" ? "…" : photoUrl ? t("t_changePhoto") : t("t_addPhoto")}</Text>
          </Pressable>
          {photoUrl ? (
            <Pressable onPress={removePhoto} disabled={!!busy} accessibilityRole="button">
              <Text style={[styles.link, { color: colors.red }]}>{t("t_removePhotoBtn")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <Caption title={t("t_orAnimal")} />
      <View style={styles.animals}>
        {Object.entries(AVATAR_EMOJI).map(([key, emoji]) => {
          const on = key === avatar && !photoUrl;
          return (
            <PressableScale
              key={key}
              scaleTo={0.9}
              onPress={() => pickAvatar(key)}
              style={[styles.animal, on && styles.animalOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={key}
            >
              <Text style={styles.emoji}>{emoji}</Text>
            </PressableScale>
          );
        })}
      </View>

      <Field label={t("t_firstName")} value={firstName} onChangeText={setFirstName} error={errors.firstName} leftIcon="person-outline" />
      <Field label={t("t_lastName")} value={lastName} onChangeText={setLastName} leftIcon="person-outline" />
      <Field label={t("t_phoneLabel")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+998 90 123 45 67" error={errors.phone} leftIcon="call-outline" />
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" placeholder="name@example.com" error={errors.email} leftIcon="mail-outline" />
      {staff !== null ? (
        <Field
          label={t("t_position")}
          value={position}
          onChangeText={setPosition}
          placeholder={t("t_positionPlaceholder")}
          leftIcon="briefcase-outline"
          editable={staff !== undefined}
        />
      ) : null}
      <Text style={styles.hint}>{t("t_profileHint")}</Text>
    </FormShell>
  );
}

const makeStyles = (c) => ({
  photoBox: { alignItems: "center", gap: space[2], paddingVertical: space[3] },
  camera: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: c.teal,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: c.background,
  },
  name: { ...type.h3, fontFamily: "Inter_700Bold", color: c.textPrimary },
  photoActions: { flexDirection: "row", gap: space[5] },
  link: { ...type.bodySmall, fontFamily: "Inter_700Bold" },
  animals: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  animal: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 2, borderColor: c.border },
  animalOn: { borderColor: c.teal, backgroundColor: c.softTeal },
  emoji: { fontSize: 26 },
  hint: { ...type.caption, fontFamily: "Inter_400Regular", color: c.textSecondary },
});
