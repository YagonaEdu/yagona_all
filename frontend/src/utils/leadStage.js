import { t } from "@/i18n";

/* The backend creates five default funnel stages with English names; show those
   in the cabinet language. Stages the centre named itself are shown as typed. */
const DEFAULT_STAGES = {
  new: "aCrm.stageNew",
  contacted: "aCrm.stageContacted",
  "trial lesson": "aCrm.stageTrial",
  won: "aCrm.stageWon",
  lost: "aCrm.stageLost",
};

export function stageName(stage) {
  const name = typeof stage === "string" ? stage : stage?.name;
  if (!name) return "";
  const key = DEFAULT_STAGES[name.trim().toLowerCase()];
  return key ? t(key) : name;
}
