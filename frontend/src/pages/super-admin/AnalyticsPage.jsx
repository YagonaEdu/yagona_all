import { useEffect, useMemo, useState } from "react";
import { Banner, Button, DataTable, PageHeader } from "@/components/ui";
import { LICENSE_LABELS, PLAN_LABELS } from "@/constants";
import {
  listPlatformPlans,
  listPlatformTenants,
  platformStudentsSummary,
} from "@/services/tenant";
import { formatDate, money } from "@/utils/format";
import { monthlyRevenue } from "./platform";
import { Figures, LoadingState } from "./saUi";

export default function AnalyticsPage() {
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setError("");
      try {
        const [centers, catalog, studentsSummary] = await Promise.all([
          listPlatformTenants(),
          listPlatformPlans(),
          platformStudentsSummary(),
        ]);
        setTenants(centers);
        setPlans(catalog);
        setSummary(studentsSummary);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const mrr = monthlyRevenue(tenants);
  const studentsTotal = tenants.reduce((sum, row) => sum + Number(row.student_count || 0), 0);
  const staffTotal = tenants.reduce((sum, row) => sum + Number(row.staff_count || 0), 0);
  const paid = tenants.filter((row) => row.license_status === "active").length;
  const trial = tenants.filter((row) => row.license_status === "trial").length;
  const expired = tenants.filter((row) => row.license_status === "expired").length;
  const fullPack = tenants.filter((row) => row.includes_crm && row.includes_app).length;
  const crmOnly = tenants.filter((row) => row.includes_crm && !row.includes_app).length;
  const appOnly = tenants.filter((row) => row.includes_app && !row.includes_crm).length;

  const byPlan = useMemo(() => {
    const map = {};
    plans.forEach((plan) => {
      map[plan.code] = {
        code: plan.code,
        name: plan.name,
        centers: 0,
        students: 0,
        mrr: 0,
      };
    });
    tenants.forEach((row) => {
      if (!map[row.plan]) {
        map[row.plan] = {
          code: row.plan,
          name: PLAN_LABELS[row.plan] || row.plan,
          centers: 0,
          students: 0,
          mrr: 0,
        };
      }
      map[row.plan].centers += 1;
      map[row.plan].students += Number(row.student_count || 0);
      map[row.plan].mrr += monthlyRevenue([row]);
    });
    return Object.values(map).sort((a, b) => b.centers - a.centers);
  }, [tenants, plans]);

  const topCenters = useMemo(
    () =>
      [...tenants]
        .sort((a, b) => Number(b.student_count || 0) - Number(a.student_count || 0))
        .slice(0, 10),
    [tenants],
  );

  function planName(code) {
    return plans.find((item) => item.code === code)?.name || PLAN_LABELS[code] || code;
  }

  async function exportAnalytics() {
    if (!tenants.length) {
      setError("Нет данных для экспорта.");
      return;
    }
    setError("");
    setExporting(true);
    try {
      const { downloadExcelBook, excelStamp } = await import("@/utils/exportExcel");
      downloadExcelBook(`yagona-analitika_${excelStamp()}.xlsx`, [
        {
          name: "Сводка",
          rows: [
            { metric: "Центры", value: tenants.length },
            { metric: "Оплачено", value: paid },
            { metric: "Пробный", value: trial },
            { metric: "Истекло", value: expired },
            { metric: "Выручка в месяц", value: mrr },
            { metric: "Ученики (сводка)", value: summary?.students ?? studentsTotal },
            { metric: "Ученики активные", value: summary?.active ?? "" },
            {
              metric: "С абонементом",
              value: summary?.with_active_subscription ?? "",
            },
            {
              metric: "Истёк абонемент",
              value: summary?.expired_subscription ?? "",
            },
            { metric: "Сотрудники", value: staffTotal },
            { metric: "Полный пакет CRM+App", value: fullPack },
            { metric: "Только CRM", value: crmOnly },
            { metric: "Только приложение", value: appOnly },
          ],
          columns: [
            { key: "metric", title: "Показатель" },
            { key: "value", title: "Значение" },
          ],
        },
        {
          name: "По тарифам",
          rows: byPlan,
          columns: [
            { key: "name", title: "Тариф" },
            { key: "code", title: "Код" },
            { key: "centers", title: "Центры" },
            { key: "students", title: "Ученики" },
            { key: "mrr", title: "Выручка в месяц" },
          ],
        },
        {
          name: "Центры",
          rows: tenants,
          columns: [
            { key: "name", title: "Центр" },
            { key: "slug", title: "Slug" },
            { key: "city", title: "Город", value: (row) => row.city || "" },
            { key: "plan", title: "Тариф", value: (row) => planName(row.plan) },
            {
              key: "monthly_price",
              title: "Цена / мес",
              value: (row) => Number(row.monthly_price || 0),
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
              key: "student_count",
              title: "Ученики",
              value: (row) => row.student_count ?? 0,
            },
            {
              key: "staff_count",
              title: "Сотрудники",
              value: (row) => row.staff_count ?? 0,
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
        title="Аналитика"
        actions={
          <Button
            className="secondary"
            busy={exporting}
            disabled={!tenants.length}
            onClick={exportAnalytics}
          >
            Скачать Excel
          </Button>
        }
      />
      <Banner>{error}</Banner>
      <Figures
        loading={loading}
        items={[
          { label: "Центры", value: tenants.length, hint: `оплачены: ${paid}, пробные: ${trial}` },
          { label: "Выручка в месяц", value: money(mrr), hint: "по оплаченным центрам" },
          { label: "Сотрудники", value: staffTotal },
          {
            label: "Полный пакет",
            value: fullPack,
            hint: `только CRM: ${crmOnly}, только приложение: ${appOnly}`,
          },
        ]}
      />
      <Figures
        loading={loading}
        items={[
          { label: "Ученики", value: summary?.students ?? studentsTotal },
          { label: "Активные", value: summary?.active ?? "—" },
          { label: "С абонементом", value: summary?.with_active_subscription ?? "—" },
          { label: "Абонемент истёк", value: summary?.expired_subscription ?? "—" },
        ]}
      />

      <div className="sa-split">
        <section className="card">
          <div className="section-head">
            <h3>По тарифам</h3>
          </div>
          {loading ? (
            <LoadingState />
          ) : (
            <DataTable
              rows={byPlan}
              empty="Нет данных"
              columns={[
                { key: "name", title: "Тариф" },
                { key: "centers", title: "Центры" },
                { key: "students", title: "Ученики" },
                {
                  key: "mrr",
                  title: "Выручка в месяц",
                  render: (row) => money(row.mrr),
                },
              ]}
            />
          )}
        </section>

        <section className="card">
          <div className="section-head">
            <h3>Топ центров по ученикам</h3>
          </div>
          {loading ? (
            <LoadingState />
          ) : (
            <DataTable
              rows={topCenters}
              empty="Нет данных"
              columns={[
                { key: "name", title: "Центр" },
                { key: "student_count", title: "Ученики" },
                { key: "staff_count", title: "Сотрудники" },
                {
                  key: "plan",
                  title: "Тариф",
                  render: (row) => planName(row.plan),
                },
              ]}
            />
          )}
        </section>
      </div>
    </div>
  );
}
