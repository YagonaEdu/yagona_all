import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Banner, Button, DataTable, PageHeader } from "@/components/ui";
import { CYCLE_LABELS, LICENSE_LABELS } from "@/constants";
import { listPlatformPlans, listPlatformTenants, patchPlatformTenant } from "@/services/tenant";
import { addDays, formatDate, money } from "@/utils/format";
import { countByStatus, daysUntil, monthlyRevenue, planName } from "./platform";
import { Figures, LoadingState } from "./saUi";
import TariffDialog from "./TariffDialog";

function leftText(row) {
  const left = daysUntil(row.licensed_until);
  if (left == null) return "";
  if (left < 0) return `истекла ${-left} дн. назад`;
  return left === 0 ? "последний день" : `осталось ${left} дн.`;
}

export default function LicensesPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const [centers, catalog] = await Promise.all([listPlatformTenants(), listPlatformPlans()]);
      setTenants(centers);
      setPlans(catalog);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function extend(row) {
    setError("");
    setInfo("");
    setBusyId(row.id);
    try {
      const until = addDays(row.licensed_until, 30);
      await patchPlatformTenant(row.id, { licensed_until: until });
      setInfo(`«${row.name}»: оплачено до ${formatDate(until)}`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  const closeTariff = useCallback(() => setTarget(null), []);

  async function onSaved(updated) {
    setTarget(null);
    setError("");
    setInfo(`«${updated.name}»: тариф сохранён`);
    await load();
  }

  const counts = countByStatus(tenants);
  // The ones that end first are on top.
  const rows = useMemo(
    () =>
      [...tenants].sort((a, b) =>
        String(a.licensed_until || "9999").localeCompare(String(b.licensed_until || "9999")),
      ),
    [tenants],
  );

  return (
    <div>
      <PageHeader
        title="Лицензии"
        subtitle="Кто до какого числа оплатил. Сверху те, у кого срок заканчивается раньше."
        actions={
          <Link className="btn secondary" to="/super/plans">
            Каталог тарифов
          </Link>
        }
      />
      <Banner>{error}</Banner>
      <Banner tone="ok">{info}</Banner>
      <Figures
        loading={loading}
        items={[
          { label: "Оплачено", value: counts.active },
          { label: "Пробные", value: counts.trial },
          { label: "Истекли", value: counts.expired, tone: counts.expired ? "danger" : "" },
          {
            label: "Выручка в месяц",
            value: money(monthlyRevenue(tenants)),
            hint: "по оплаченным центрам",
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
            onRowClick={(row) => navigate(`/super/centers?id=${row.id}`)}
            columns={[
              {
                key: "name",
                title: "Центр",
                render: (row) => (
                  <div className="center-cell">
                    <strong>{row.name}</strong>
                    <span>{row.city || `/${row.slug}`}</span>
                  </div>
                ),
              },
              {
                key: "licensed_until",
                title: "Оплачено до",
                render: (row) => (
                  <div className="center-cell is-plain">
                    <strong>{formatDate(row.licensed_until)}</strong>
                    <span>{leftText(row)}</span>
                  </div>
                ),
              },
              {
                key: "license_status",
                title: "Статус",
                render: (row) => (
                  <Badge value={row.license_status} label={LICENSE_LABELS[row.license_status]} />
                ),
              },
              {
                key: "plan",
                title: "Тариф",
                render: (row) => (
                  <div className="center-cell is-plain">
                    <strong>{planName(row.plan, plans)}</strong>
                    <span>{CYCLE_LABELS[row.billing_cycle] || row.billing_cycle}</span>
                  </div>
                ),
              },
              {
                key: "monthly_price",
                title: "Цена в месяц",
                align: "right",
                render: (row) => money(row.monthly_price, row.currency || "UZS"),
              },
              {
                key: "actions",
                title: "",
                stopRowClick: true,
                render: (row) => (
                  <div className="table-actions">
                    <Button className="secondary compact" onClick={() => setTarget(row)}>
                      Тариф
                    </Button>
                    <Button
                      className="secondary compact"
                      busy={busyId === row.id}
                      onClick={() => extend(row)}
                    >
                      +30 дней
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
      </section>
      {target ? (
        <TariffDialog center={target} plans={plans} onClose={closeTariff} onSaved={onSaved} />
      ) : null}
    </div>
  );
}
