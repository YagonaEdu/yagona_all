import { useState } from "react";
import { Chips, Pill, Screen } from "../../components/ui";
import { formatDayMonth } from "../../home/formatters";
import { useLanguage } from "../../i18n/LanguageContext";
import { openLink } from "../../openLink";
import { formatUzPhone } from "../../phone";
import LeadStageSheet from "../sheets/LeadStageSheet";
import { combine, listPath, useQuery } from "../useQuery";
import { CallButton, ListCard, ListItem, QueryState, SearchField, SoftAvatar } from "../ui";

// Translation keys; Telegram and Instagram are brand names.
const SOURCE_KEYS = { manual: "ownSrcManual", website: "ownSrcWebsite", other: "ownSrcOther" };
const SOURCE_NAMES = { telegram: "Telegram", instagram: "Instagram" };

export default function OwnerLeadsScreen({ navigation }) {
  const { t, language } = useLanguage();
  const stages = useQuery(listPath("/lead-stages", { ordering: "position" }), { list: true });
  const leads = useQuery(listPath("/leads", { ordering: "-created_at" }), { list: true });
  const all = combine(stages, leads);
  const [stage, setStage] = useState("all");
  const [search, setSearch] = useState("");
  const [stageLead, setStageLead] = useState(null);
  const now = new Date();

  const stageList = [...(stages.data || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const leadList = leads.data || [];
  const needle = search.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  const list = leadList.filter((lead) => {
    if (stage !== "all" && String(lead.stage) !== stage) return false;
    if (!needle) return true;
    return (
      String(lead.full_name || "").toLowerCase().includes(needle) ||
      (digits.length >= 3 && String(lead.phone || "").includes(digits))
    );
  });
  const stageOf = (id) => stageList.find((s) => String(s.id) === String(id));
  const source = (value) => (SOURCE_KEYS[value] ? t(SOURCE_KEYS[value]) : SOURCE_NAMES[value] || value);

  return (
    <Screen title={t("ownLeads")} onBack={navigation.goBack} refreshing={all.refreshing} onRefresh={all.refresh}>
      <SearchField value={search} onChangeText={setSearch} placeholder={t("ownSearchLeads")} />
      <Chips
        value={stage}
        onChange={setStage}
        options={[
          { value: "all", label: t("all"), count: leadList.length || undefined },
          ...stageList.map((s) => ({
            value: String(s.id),
            label: s.name,
            count: leadList.filter((lead) => String(lead.stage) === String(s.id)).length || undefined,
          })),
        ]}
      />
      <QueryState
        query={all}
        skeletons={4}
        empty={!list.length}
        emptyIcon={needle ? "search-outline" : "funnel-outline"}
        emptyTitle={needle ? t("ownNothingFound") : t("ownNoLeads")}
      >
        <ListCard caption={t("ownShownCount", { count: list.length })}>
          {list.map((lead, index) => {
            const leadStage = stageOf(lead.stage);
            const follow = lead.next_follow_up_at ? new Date(lead.next_follow_up_at) : null;
            const closed = leadStage?.is_won || leadStage?.is_lost;
            const late = follow && follow < now && !closed;
            return (
              <ListItem
                key={lead.id}
                leading={<SoftAvatar name={lead.full_name} tone={leadStage?.is_won ? "teal" : closed ? "gray" : "blue"} />}
                title={lead.full_name}
                subtitle={[lead.phone ? formatUzPhone(lead.phone) : null, source(lead.source)].filter(Boolean).join(" · ")}
                meta={
                  <>
                    {leadStage ? (
                      <Pill label={leadStage.name} tone={leadStage.is_won ? "teal" : closed ? "gray" : "blue"} />
                    ) : null}
                    {follow && !closed ? (
                      <Pill
                        label={t("ownFollowUp", { date: formatDayMonth(follow, language) })}
                        tone={late ? "red" : "gray"}
                        dot={false}
                      />
                    ) : null}
                  </>
                }
                trailing={
                  lead.phone ? (
                    <CallButton
                      label={`${t("ownCall")} ${lead.full_name}`}
                      onPress={() => openLink(`tel:+${String(lead.phone).replace(/\D/g, "")}`)}
                    />
                  ) : null
                }
                onPress={() => setStageLead(lead)}
                accessibilityLabel={`${lead.full_name}. ${t("ownChangeStage")}`}
                last={index === list.length - 1}
              />
            );
          })}
        </ListCard>
      </QueryState>
      <LeadStageSheet
        lead={stageLead}
        stages={stageList}
        onClose={() => setStageLead(null)}
        onSaved={leads.refresh}
      />
    </Screen>
  );
}
