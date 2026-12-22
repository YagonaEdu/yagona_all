import { useEffect, useState } from "react";
import { Banner, Button, Field } from "@/components/ui";
import { patchPlatformTenant } from "@/services/tenant";
import { addDays, money } from "@/utils/format";
import { planName } from "./platform";

/** Active plans plus the centre's own one, even if that plan was switched off later. */
export function planChoices(plans, currentCode = "") {
  const rows = plans
    .filter((item) => item.is_active || item.code === currentCode)
    .map((item) => ({
      value: item.code,
      label: item.is_active ? item.name : `${item.name} (отключён)`,
      hint: item.is_trial ? "Пробный" : `${money(item.default_monthly_price)} / мес`,
    }));
  if (currentCode && !rows.some((item) => item.value === currentCode)) {
    rows.unshift({ value: currentCode, label: planName(currentCode), hint: "Нет в каталоге" });
  }
  return rows;
}

/** What a centre gets when this plan is chosen. */
export function planDefaults(plans, code) {
  const found = plans.find((item) => item.code === code);
  if (!found) return { plan: code };
  return {
    plan: code,
    monthly_price: String(found.default_monthly_price ?? "0"),
    billing_cycle: found.default_billing_cycle || "yearly",
    includes_crm: found.includes_crm,
    includes_app: found.includes_app,
  };
}

/** Plan, price, paid-until date and products of one centre. Never switches the centre on or off. */
export default function TariffDialog({ center, plans, onClose, onSaved }) {
  const [form, setForm] = useState({
    plan: center.plan || "",
    billing_cycle: center.billing_cycle || "yearly",
    monthly_price: center.monthly_price != null ? String(center.monthly_price) : "0",
    licensed_until: String(center.licensed_until || "").slice(0, 10),
    includes_crm: center.includes_crm !== false,
    includes_app: center.includes_app !== false,
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(event) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (partial) => setForm((prev) => ({ ...prev, ...partial }));

  async function save(event) {
    event.preventDefault();
    if (!form.includes_crm && !form.includes_app) return setError("Выберите CRM и/или приложение");
    if (!form.licensed_until) return setError("Укажите, до какого числа оплачено");
    if (!(Number(form.monthly_price) >= 0)) return setError("Цена должна быть числом");
    setError("");
    setBusy(true);
    try {
      onSaved(
        await patchPlatformTenant(center.id, { ...form, monthly_price: form.monthly_price || "0" }),
      );
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Тариф центра">
      <button type="button" className="overlay-backdrop" aria-label="Закрыть" onClick={onClose} />
      <form className="sheet" onSubmit={save} noValidate>
        <div className="sheet-head">
          <div>
            <h2>Тариф: {center.name}</h2>
            <p className="muted">При выборе тарифа подставятся его цена, цикл и продукты.</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
        </div>
        <div className="sheet-body">
          <Banner>{error}</Banner>
          <div className="plan-pick-grid">
            {planChoices(plans, center.plan).map((plan) => (
              <button
                key={plan.value}
                type="button"
                className={`plan-pick${form.plan === plan.value ? " is-on" : ""}`}
                aria-pressed={form.plan === plan.value}
                onClick={() => set(planDefaults(plans, plan.value))}
              >
                <strong>{plan.label}</strong>
                <span>{plan.hint}</span>
              </button>
            ))}
          </div>
          <div className="grid cols-2" style={{ gap: 12, marginTop: 16 }}>
            <Field label="Оплата">
              <select
                value={form.billing_cycle}
                onChange={(event) => set({ billing_cycle: event.target.value })}
              >
                <option value="monthly">Ежемесячно</option>
                <option value="yearly">Ежегодно</option>
              </select>
            </Field>
            <Field label="Цена в месяц, UZS">
              <input
                inputMode="decimal"
                value={form.monthly_price}
                onChange={(event) => set({ monthly_price: event.target.value })}
              />
            </Field>
            <Field label="Оплачено до">
              <input
                type="date"
                value={form.licensed_until}
                onChange={(event) => set({ licensed_until: event.target.value })}
              />
            </Field>
            <div className="sa-date-steps">
              {[30, 365].map((days) => (
                <Button
                  key={days}
                  className="secondary"
                  onClick={() => set({ licensed_until: addDays(form.licensed_until, days) })}
                >
                  {days === 30 ? "+30 дней" : "+1 год"}
                </Button>
              ))}
            </div>
          </div>
          <div className="product-picks" style={{ marginTop: 16 }}>
            {[
              ["includes_crm", "CRM", "Лиды, воронка, продажи"],
              ["includes_app", "Приложение", "Кабинет ученика и расписание"],
            ].map(([key, title, hint]) => (
              <label key={key} className={`product-pick${form[key] ? " is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={form[key]}
                  onChange={(event) => set({ [key]: event.target.checked })}
                />
                <strong>{title}</strong>
                <span>{hint}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="wizard-actions sheet-foot">
          <Button className="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" busy={busy}>
            Сохранить
          </Button>
        </div>
      </form>
    </div>
  );
}
