import { useState } from "react";
import { Switch, Text, View } from "react-native";
import { api } from "../../api";
import { Card, Chips, Field, ListRow, Notice, PrimaryButton, Screen, Segmented } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { listPath, useQuery } from "../useQuery";
import { QueryState, errorText } from "../ui";
import { space, type, useStyles, useTheme } from "../../theme";

export default function OwnerComposeScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const { t } = useLanguage();
  const toast = useToast();
  const groups = useQuery(listPath("/groups", { status: "active", ordering: "name" }), { list: true });
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [audience, setAudience] = useState("all_students");
  const [groupId, setGroupId] = useState(null);
  const [priority, setPriority] = useState("normal");
  const [push, setPush] = useState(true);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    const found = {};
    if (!title.trim()) found.title = t("ownFieldRequired");
    if (!message.trim()) found.message = t("ownFieldRequired");
    if (audience === "group" && !groupId) found.group = t("ownPickGroup");
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await api.post("/notifications/send", {
        title: title.trim(),
        message: message.trim(),
        category: "announcement",
        priority,
        recipient_type: audience,
        ...(audience === "group" ? { group_id: groupId } : {}),
        send_push: push,
      });
      toast(t("ownSentToast"));
      navigation.goBack();
    } catch (error) {
      const text = errorText(t, error);
      setFailure(error?.status === 400 ? error.message : `${text.title}. ${text.body}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title={t("ownNewNotification")}
      onBack={navigation.goBack}
      footer={<PrimaryButton title={t("ownSend")} icon="paper-plane-outline" onPress={send} busy={busy} />}
    >
      <Notice>{failure}</Notice>
      <Text style={styles.label}>{t("ownAudience")}</Text>
      <Segmented
        value={audience}
        onChange={(value) => {
          setAudience(value);
          setErrors((prev) => ({ ...prev, group: undefined }));
        }}
        options={[
          { value: "all_students", label: t("ownToAllStudents") },
          { value: "group", label: t("ownToGroup") },
        ]}
      />
      {audience === "group" ? (
        <QueryState
          query={groups}
          skeletons={1}
          height={40}
          empty={!(groups.data || []).length}
          emptyIcon="layers-outline"
          emptyTitle={t("ownNoGroups")}
        >
          <View style={styles.block}>
            <Chips
              value={groupId}
              onChange={(value) => {
                setGroupId(value);
                setErrors((prev) => ({ ...prev, group: undefined }));
              }}
              options={(groups.data || []).map((group) => ({ value: group.id, label: group.name }))}
            />
            {errors.group ? <Text style={styles.error}>{errors.group}</Text> : null}
          </View>
        </QueryState>
      ) : null}

      <Field
        label={t("ownMsgTitle")}
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          setErrors((prev) => ({ ...prev, title: undefined }));
        }}
        error={errors.title}
        placeholder={t("ownMsgTitlePlaceholder")}
        editable={!busy}
      />
      <Field
        label={t("ownMsgText")}
        value={message}
        onChangeText={(value) => {
          setMessage(value);
          setErrors((prev) => ({ ...prev, message: undefined }));
        }}
        error={errors.message}
        placeholder={t("ownMsgTextPlaceholder")}
        multiline
        editable={!busy}
      />

      <Text style={styles.label}>{t("ownPriority")}</Text>
      <Segmented
        value={priority}
        onChange={setPriority}
        options={[
          { value: "normal", label: t("ownPrioNormal") },
          { value: "important", label: t("ownPrioImportant") },
          { value: "critical", label: t("ownPrioCritical") },
        ]}
      />
      <Card>
        <ListRow
          icon="phone-portrait-outline"
          title={t("ownSendPush")}
          subtitle={t("ownSendPushSub")}
          right={
            <Switch
              value={push}
              onValueChange={setPush}
              trackColor={{ true: colors.teal, false: colors.track }}
              thumbColor="#FFFFFF"
              accessibilityLabel={t("ownSendPush")}
            />
          }
          last
        />
      </Card>
    </Screen>
  );
}

const makeStyles = (c) => ({
  label: { ...type.h3, color: c.textPrimary, marginTop: space[1] },
  block: { gap: space[2] },
  error: { ...type.caption, color: c.error },
});
