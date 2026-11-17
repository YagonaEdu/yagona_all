import { useMemo, useState } from "react";
import { Chips, Pill, Screen } from "../../components/ui";
import { formatUzPhone } from "../../phone";
import { useLanguage } from "../../i18n/LanguageContext";
import { listPath, useQuery } from "../useQuery";
import { ListCard, ListItem, QueryState, SearchField, SoftAvatar, statusPill } from "../ui";

export default function OwnerStudentsScreen({ navigation }) {
  const { t } = useLanguage();
  const students = useQuery(listPath("/students", { ordering: "full_name" }), { list: true });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");

  const all = students.data || [];
  const counts = useMemo(() => {
    const result = { all: all.length };
    all.forEach((item) => {
      result[item.status] = (result[item.status] || 0) + 1;
    });
    return result;
  }, [all]);

  const needle = search.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const list = all.filter((item) => {
    if (status !== "all" && item.status !== status) return false;
    if (!needle) return true;
    return (
      String(item.full_name || "").toLowerCase().includes(needle) ||
      String(item.email || "").toLowerCase().includes(needle) ||
      (digits.length >= 3 && String(item.phone || "").includes(digits))
    );
  });

  return (
    <Screen title={t("ownTabStudents")} refreshing={students.refreshing} onRefresh={students.refresh}>
      <SearchField value={search} onChangeText={setSearch} placeholder={t("ownSearchStudents")} />
      <Chips
        value={status}
        onChange={setStatus}
        options={[
          { value: "active", label: t("ownStActive"), count: counts.active },
          { value: "inactive", label: t("ownStInactive"), count: counts.inactive },
          { value: "archived", label: t("ownStArchived"), count: counts.archived },
          { value: "all", label: t("all"), count: counts.all },
        ]}
      />
      <QueryState
        query={students}
        skeletons={5}
        height={64}
        empty={!list.length}
        emptyIcon={needle ? "search-outline" : "people-outline"}
        emptyTitle={needle ? t("ownNothingFound") : t("ownNoStudents")}
        emptyBody={needle ? t("ownNothingFoundHint") : t("ownNoStudentsHint")}
      >
        <ListCard caption={t("ownShownCount", { count: list.length })}>
          {list.map((item, index) => {
            const pill = statusPill(t, "student", item.status);
            return (
              <ListItem
                key={item.id}
                leading={<SoftAvatar name={item.full_name} tone={item.status === "active" ? "blue" : "gray"} />}
                title={item.full_name}
                subtitle={item.phone ? formatUzPhone(item.phone) : item.email || t("ownNoContacts")}
                trailing={status === "all" ? <Pill label={pill.label} tone={pill.tone} /> : undefined}
                onPress={() => navigation.navigate("OwnerStudent", { student: item })}
                accessibilityLabel={`${item.full_name}, ${pill.label}`}
                last={index === list.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>
    </Screen>
  );
}
