import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { api } from "../../api";
import { Card, Field, IconTile, Notice, Pill, PrimaryButton, Screen, SectionTitle, TextAction } from "../../components/ui";
import { useToast } from "../../components/Toast";
import { useLanguage } from "../../i18n/LanguageContext";
import { useOwner } from "../OwnerProvider";
import { useQuery } from "../useQuery";
import { InfoRow, QueryState, errorText, formatFullDate } from "../ui";
import { space, type, useStyles } from "../../theme";

// Contact fields the owner can edit from the phone; legal details stay in the web cabinet.
const EDITABLE = [
  { key: "name", label: "ownCenterName", required: true },
  { key: "short_name", label: "ownShortName" },
  { key: "description", label: "ownDescription", multiline: true },
  { key: "contact_phone", label: "ownPhone", keyboard: "phone-pad" },
  { key: "contact_email", label: "Email", keyboard: "email-address" },
  { key: "telegram", label: "Telegram" },
  { key: "website", label: "ownWebsite", keyboard: "url" },
  { key: "city", label: "ownCity" },
  { key: "legal_address", label: "ownAddress" },
];

const LICENSE_TONE = { active: "teal", trial: "blue", expiring: "amber", expired: "red", suspended: "red" };

export default function OwnerCenterScreen({ navigation }) {
  const styles = useStyles(makeStyles);
  const { t, language } = useLanguage();
  const toast = useToast();
  const { membership } = useOwner();
  const settings = useQuery("/tenant/settings");
  const data = settings.data;
  const canEdit = ["owner", "admin"].includes(membership?.role);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const label = (key) => (key.startsWith("own") ? t(key) : key);

  useEffect(() => {
    if (!data || editing) return;
    setForm(Object.fromEntries(EDITABLE.map(({ key }) => [key, data[key] || ""])));
  }, [data, editing]);

  function cancel() {
    setEditing(false);
    setErrors({});
    setFailure("");
  }

  async function save() {
    const found = {};
    EDITABLE.forEach(({ key, required }) => {
      if (required && !String(form[key] || "").trim()) found[key] = t("ownFieldRequired");
    });
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) return;
    // Send only what changed: PATCH is partial.
    const changes = Object.fromEntries(
      EDITABLE.map(({ key }) => [key, String(form[key] || "").trim()]).filter(([key, value]) => value !== (data[key] || "")),
    );
    if (!Object.keys(changes).length) {
      setEditing(false);
      return;
    }
    setBusy(true);
    try {
      await api.patch("/tenant/settings", changes);
      await settings.refresh();
      setEditing(false);
      toast(t("ownSaved"));
    } catch (error) {
      const payload = error?.payload && typeof error.payload === "object" ? error.payload.details || error.payload : null;
      const mapped = {};
      if (error?.status === 400 && payload) {
        EDITABLE.forEach(({ key }) => {
          if (payload[key]) mapped[key] = [].concat(payload[key]).join(" ");
        });
      }
      setErrors(mapped);
      if (!Object.keys(mapped).length) {
        const text = errorText(t, error);
        setFailure(error?.status === 400 ? error.message : `${text.title}. ${text.body}`);
      }
    } finally {
      setBusy(false);
    }
  }

  const sub = data?.subscription;
  return (
    <Screen
      title={t("ownCenterSettings")}
      onBack={navigation.goBack}
      refreshing={settings.refreshing}
      onRefresh={editing ? undefined : settings.refresh}
      right={data && canEdit && !editing ? <TextAction title={t("ownEdit")} onPress={() => setEditing(true)} /> : null}
      footer={
        editing ? (
          <View style={styles.footer}>
            <View style={styles.flex}>
              <PrimaryButton title={t("ownCancel")} variant="outline" onPress={cancel} disabled={busy} />
            </View>
            <View style={styles.flex}>
              <PrimaryButton title={t("ownSave")} onPress={save} busy={busy} />
            </View>
          </View>
        ) : null
      }
    >
      <QueryState query={settings} skeletons={3} height={120}>
        {data ? (
          <View style={styles.block}>
            <Card style={styles.head}>
              <IconTile icon="business-outline" tone="blue" size={56} />
              <View style={styles.flex}>
                <Text style={styles.name}>{data.name}</Text>
                {data.usage ? (
                  <Text style={styles.meta}>
                    {t("ownUsage", { students: data.usage.students?.count ?? 0, staff: data.usage.staff?.count ?? 0 })}
                  </Text>
                ) : null}
              </View>
            </Card>

            {sub ? (
              <Card style={styles.sub}>
                <View style={styles.subHead}>
                  <Text style={styles.cardTitle}>{t("ownPlan", { plan: sub.plan_name || sub.plan_code || "—" })}</Text>
                  {sub.status ? <Pill label={sub.status} tone={LICENSE_TONE[sub.license_status] || "blue"} /> : null}
                </View>
                {sub.licensed_until ? (
                  <Text style={styles.meta}>
                    {t("ownLicensedUntil", { date: formatFullDate(sub.licensed_until, language) })}
                    {sub.days_left != null ? ` · ${t("ownDaysLeft", { count: sub.days_left })}` : ""}
                  </Text>
                ) : null}
              </Card>
            ) : null}

            {editing ? (
              <View style={styles.form}>
                <Notice>{failure}</Notice>
                {EDITABLE.map((field) => (
                  <Field
                    key={field.key}
                    label={label(field.label)}
                    value={form[field.key]}
                    onChangeText={(value) => {
                      setForm((prev) => ({ ...prev, [field.key]: value }));
                      setErrors((prev) => ({ ...prev, [field.key]: undefined }));
                    }}
                    error={errors[field.key]}
                    keyboardType={field.keyboard}
                    multiline={field.multiline}
                    editable={!busy}
                  />
                ))}
              </View>
            ) : (
              <>
                <SectionTitle title={t("ownContacts")} />
                <Card>
                  {EDITABLE.filter(({ key }) => key !== "name").map(({ key, label: labelKey }) => (
                    <InfoRow key={key} label={label(labelKey)} value={data[key]} />
                  ))}
                  {EDITABLE.every(({ key }) => key === "name" || !data[key]) ? (
                    <Text style={styles.meta}>{t("ownNoContactsCenter")}</Text>
                  ) : null}
                </Card>
                <SectionTitle title={t("ownLegal")} />
                <Card>
                  <InfoRow label={t("ownLegalName")} value={data.legal_name} />
                  <InfoRow label={t("ownStir")} value={data.stir} />
                  <InfoRow label={t("ownDirector")} value={data.director_name} />
                  <InfoRow label={t("ownContract")} value={data.contract_number} />
                  <Text style={styles.meta}>{t("ownLegalHint")}</Text>
                </Card>
              </>
            )}
          </View>
        ) : null}
      </QueryState>
    </Screen>
  );
}

const makeStyles = (c) => ({
  flex: { flex: 1, minWidth: 0 },
  block: { gap: space[4] },
  head: { flexDirection: "row", alignItems: "center", gap: space[4] },
  name: { ...type.h2, color: c.textPrimary },
  meta: { ...type.bodySmall, color: c.textSecondary },
  sub: { gap: space[2] },
  subHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[2] },
  cardTitle: { ...type.h3, color: c.textPrimary, flex: 1 },
  form: { gap: space[3] },
  footer: { flexDirection: "row", gap: space[3] },
});
