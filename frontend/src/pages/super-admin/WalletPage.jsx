import { useEffect, useMemo, useState } from "react";
import { Banner, Badge, Button, DataTable, PageHeader } from "@/components/ui";
import { CYCLE_LABELS, LICENSE_LABELS } from "@/constants";
import { listPlatformPlans, listPlatformTenants } from "@/services/tenant";
import { formatDate, money } from "@/utils/format";
import { countByStatus, monthlyRevenue, planName as planTitle } from "./platform";
import { Figures, LoadingState } from "./saUi";

export default function WalletPage() {
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setError("");
      try {
        const [centers, catalog] = await Promise.all([
          listPlatformTenants(),
          listPlatformPlans(),
        ]);
        setTenants(centers);
        setPlans(catalog);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const paidMrr = monthlyRevenue(tenants);
  const counts = countByStatus(tenants);
  const trialMrr = tenants
    .filter((row) => row.license_status === "trial")
    .reduce((sum, row) => sum + Number(row.monthly_price || 0), 0);
  const lostMrr = tenants
    .filter((row) => row.license_status === "expired" || row.license_status === "suspended")
    .reduce((sum, row) => sum + Number(row.monthly_price || 0), 0);

  function planName(code) {
    return planTitle(code, plans);
  }

  const rows = useMemo(
    () =>
      [...tenants].sort(
        (a, b) => Number(b.monthly_price || 0) - Number(a.monthly_price || 0),
      ),
    [tenants],
  );

  async function exportPayments() {
    if (!rows.length) {
      setError("Нет данных для экспорта.");
      return;
    }
    setError("");
    setExporting(true);
    try {
      const { downloadExcelBook, excelStamp } = await import("@/utils/exportExcel");
      downloadExcelBook(`yagona-oplaty_${excelStamp()}.xlsx`, [
        {
          name: "Сводка",
          rows: [
            { metric: "Выручка в месяц (оплаченные)", value: paidMrr },
            { metric: "Цена пробных центров", value: trialMrr },
            { metric: "Цена истёкших и отключённых", value: lostMrr },
            { metric: "Центров", value: tenants.length },
            { metric: "Оплачено центров", value: counts.active },
            { metric: "Пробных", value: counts.trial },
            { metric: "Истекших", value: counts.expired },
            { metric: "Отключённых", value: counts.suspended },
          ],
          columns: [
            { key: "metric", title: "Показатель" },
            { key: "value", title: "Значение" },
          ],
        },
        {
          name: "Оплаты по центрам",
          rows,
          columns: [
            { key: "name", title: "Центр" },
            { key: "slug", title: "Slug" },
            { key: "city", title: "Город", value: (row) => row.city || "" },
            {
              key: "plan",
              title: "Тариф",
              value: (row) => planName(row.plan),
            },
            {
              key: "billing_cycle",
              title: "Цикл",
              value: (row) => CYCLE_LABELS[row.billing_cycle] || row.billing_cycle || "",
            },
            {
              key: "monthly_price",
              title: "Цена / мес",
              value: (row) => Number(row.monthly_price || 0),
            },
            {
              key: "currency",
              title: "Валюта",
              value: (row) => row.currency || "UZS",
            },
            {
              key: "licensed_from",
              title: "С",
              value: (row) => (row.licensed_from ? formatDate(row.licensed_from) : ""),
            },
            {
              key: "licensed_until",
              title: "Оплачено до",
              value: (row) => (row.licensed_until ? formatDate(row.licensed_until) : ""),
            },
            {
              key: "license_status",
              title: "Статус",
              value: (row) => LICENSE_LABELS[row.license_status] || row.license_status || "",
            },
            {
              key: "products",
              title: "Продукты",
              value: (row) =>
                [row.includes_crm ? "CRM" : null, row.includes_app ? "Приложение" : null]
                  .filter(Boolean)
                  .join(" + "),
            },
            {
              key: "contract_number",
              title: "Договор",
              value: (row) => row.contract_number || "",
            },
            {
              key: "student_count",
              title: "Ученики",
              value: (row) => row.student_count ?? 0,
            },
          ],
        },
      ]);
    } catch (err) {
      setError(err.message || "Не удалось скачать Excel");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Кошелёк"
        subtitle="Сколько центры платят в месяц. Считаются только действующие оплаченные лицензии."
        actions={
          <Button
            className="secondary"
            busy={exporting}
            disabled={!rows.length}
            onClick={exportPayments}
          >
            Скачать Excel
          </Button>
        }
      />
      <Banner>{error}</Banner>
      <Figures
        loading={loading}
        items={[
          { label: "Выручка в месяц", value: money(paidMrr), hint: `центров: ${counts.active}` },
          { label: "Если оплатят пробные", value: money(trialMrr), hint: `центров: ${counts.trial}` },
          {
            label: "Не платят",
            value: money(lostMrr),
            hint: `истекли: ${counts.expired}, отключены: ${counts.suspended}`,
            tone: lostMrr ? "danger" : "",
          },
        ]}
      />
      <section className="card">
        {loading ? (
          <LoadingState />
        ) : (
          <DataTable
            rows={rows}
            empty="Центров пока нет"
            columns={[
              {
                key: "name",
                title: "Центр",
                render: (row) => (
                  <div className="center-cell">
                    <strong>{row.name}</strong>
                    <span>{planName(row.plan)}</span>
                  </div>
                ),
              },
              {
                key: "monthly_price",
                title: "Цена в месяц",
                render: (row) => money(row.monthly_price, row.currency || "UZS"),
              },
              {
                key: "licensed_until",
                title: "Оплачено до",
                render: (row) => formatDate(row.licensed_until),
              },
              {
                key: "license_status",
                title: "Статус",
                render: (row) => (
                  <Badge
                    value={row.license_status}
                    label={LICENSE_LABELS[row.license_status] || row.license_status}
                  />
                ),
              },
              {
                key: "products",
                title: "Продукты",
                render: (row) => (
                  <div className="product-chips">
                    <span className={`product-chip${row.includes_crm ? " is-on" : ""}`}>CRM</span>
                    <span className={`product-chip${row.includes_app ? " is-on" : ""}`}>
                      Приложение
                    </span>
                  </div>
                ),
              },
            ]}
          />
        )}
      </section>
    </div>
  );
}
