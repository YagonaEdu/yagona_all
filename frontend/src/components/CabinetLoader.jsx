import LivingMark from "@/components/LivingMark";
import { t } from "@/i18n";

/** Shown in the middle of the screen while a cabinet is being downloaded. */
export default function CabinetLoader() {
  return (
    <div className="cab-loader" role="status" aria-label={t("common.loading")}>
      <LivingMark />
    </div>
  );
}
