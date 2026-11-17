import { useState } from "react";
import { Chips, Pill, Screen } from "../../components/ui";
import { formatMoney } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openLink } from "../../openLink";
import { formatUzPhone } from "../../phone";
import { listPath, useQuery } from "../useQuery";
import { CallButton, ListCard, ListItem, QueryState, SoftAvatar, personName, roleLabel } from "../ui";

const PAY_KEYS = { fixed: "ownPayFixed", per_lesson: "ownPayPerLesson", hourly: "ownPayHourly" };

export default function OwnerStaffScreen({ navigation }) {
  const { t, language } = useLanguage();
  const staff = useQuery(listPath("/staff"), { list: true });
  const [role, setRole] = useState("all");
  const people = (staff.data || []).filter((item) => item.role !== "student");
  const count = (value) => people.filter((item) => item.role === value).length || undefined;
  const list = role === "all" ? people : people.filter((item) => item.role === role);

  return (
    <Screen title={t("ownStaff")} onBack={navigation.goBack} refreshing={staff.refreshing} onRefresh={staff.refresh}>
      <Chips
        value={role}
        onChange={setRole}
        options={[
          { value: "all", label: t("all"), count: people.length || undefined },
          { value: "teacher", label: t("ownRoleTeachers"), count: count("teacher") },
          { value: "admin", label: t("ownRoleAdmins"), count: count("admin") },
          { value: "accountant", label: t("ownRoleAccountant"), count: count("accountant") },
          { value: "owner", label: t("ownRoleOwner"), count: count("owner") },
        ]}
      />
      <QueryState
        query={staff}
        skeletons={4}
        empty={!list.length}
        emptyIcon="id-card-outline"
        emptyTitle={t("ownNoStaff")}
      >
        <ListCard caption={t("ownShownCount", { count: list.length })}>
          {list.map((item, index) => {
            const name = personName(item.user);
            const phone = item.user?.phone;
            const salary =
              item.salary_rate != null && Number(item.salary_rate) > 0
                ? `${formatMoney(item.salary_rate, "UZS", language)}${PAY_KEYS[item.payment_type] ? ` · ${t(PAY_KEYS[item.payment_type])}` : ""}`
                : "";
            return (
              <ListItem
                key={item.id}
                leading={<SoftAvatar name={name} tone={item.is_active ? (item.role === "teacher" ? "teal" : "blue") : "gray"} />}
                title={name}
                subtitle={[roleLabel(t, item.role), item.position, phone ? formatUzPhone(phone) : null].filter(Boolean).join(" · ")}
                meta={
                  salary || !item.is_active ? (
                    <>
                      {salary ? <Pill label={salary} tone="gray" dot={false} /> : null}
                      {item.is_active ? null : <Pill label={t("ownStInactive")} tone="gray" />}
                    </>
                  ) : null
                }
                trailing={
                  phone ? (
                    <CallButton
                      label={`${t("ownCall")} ${name}`}
                      onPress={() => openLink(`tel:+${String(phone).replace(/\D/g, "")}`)}
                    />
                  ) : null
                }
                last={index === list.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>
    </Screen>
  );
}
