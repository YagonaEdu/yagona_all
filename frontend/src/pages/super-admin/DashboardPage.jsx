import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Banner, Button, DataTable, PageHeader } from "@/components/ui";
import { LICENSE_LABELS } from "@/constants";
import { getTwoFactor } from "@/services/auth/security";
import {
  enterEducationCenter,
  listPlatformAudit,
  listPlatformPlans,
  listPlatformTenants,
  patchPlatformTenant,
  platformStudentsSummary,
} from "@/services/tenant";
import { addDays, formatDate, formatWhen, money } from "@/utils/format";
import { educationHomePath } from "@/utils/routes";
import { actionLabel, isWarning } from "./audit";
import { attentionOf, centersCount, countByStatus, monthlyRevenue, planName } from "./platform";
import { Figures, LoadingState } from "./saUi";

export default function SuperDashboardPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState([]);
  const [plans, setPlans] = useState([]);
  const [summary, setSummary] = useState(null);
  const [events, setEvents] = useState([]);
  const [twoFactor, setTwoFactor] = useState(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const [centers, catalog, students, audit, device] = await Promise.all([
        listPlatformTenants(),
        listPlatformPlans(),
        platformStudentsSummary(),
        listPlatformAudit({ page_size: 7 }),
        getTwoFactor(),
      ]);
      setTenants(centers);
      setPlans(catalog);
      setSummary(students);
      setEvents(audit.results);
      setTwoFactor(device);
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
      setInfo(`«${row.name}»: оплачено до ${formatDate(until)}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  function openCenter(row) {
    enterEducationCenter(row.id, row.slug);
    navigate(educationHomePath(row.slug));
  }

  const counts = countByStatus(tenants);
  const attention = useMemo(
    () =>
      tenants
        .map((row) => ({ ...row, attention: attentionOf(row) }))
        .filter((row) => row.attention)
        .sort(
          (a, b) =>
            a.attention.order - b.attention.order ||
            String(a.licensed_until || "").localeCompare(String(b.licensed_until || "")),
        ),
    [tenants],
  );
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter((row) =>
      [row.name, row.slug, row.city, row.contract_number, row.owner?.email, row.owner?.phone]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [tenants, query]);
  const shown = found.slice(0, 10);

  return (
    <div>
      <PageHeader
        title="Обзор"
        actions={
          <Link className="btn" to="/super/centers?new=1">
            Подключить центр
          </Link>
        }
      />
      <Banner>{error}</Banner>
      <Banner tone="ok">{info}</Banner>
      {twoFactor && !twoFactor.enabled ? (
        <div className="sa-notice">
          <p>
            <strong>Кабинет защищён только паролем.</strong> Включите вход с кодом из приложения: он
            открывает данные всех центров.
          </p>
          <Link className="btn secondary" to="/super/security">
            Включить
          </Link>
        </div>
      ) : null}

      <Figures
        loading={loading}
        items={[
          {
            label: "Центры",
            value: tenants.length,
            hint: `оплачены: ${counts.active}, пробные: ${counts.trial}`,
          },
          {
            label: "Выручка в месяц",
            value: money(monthlyRevenue(tenants)),
            hint: "по оплаченным центрам",
          },
          { label: "Ученики", value: summary?.students ?? "—", hint: `активные: ${summary?.active ?? 0}` },
          {
            label: "Требуют внимания",
            value: attention.length,
            hint: `истекли: ${counts.expired}, отключены: ${counts.suspended}`,
            tone: counts.expired ? "danger" : "",
          },
        ]}
      />

      <div className="sa-split">
        <section className="card">
          <div className="section-head">
            <h3>Требуют внимания</h3>
            {attention.length > 6 ? (
              <Link className="text-action" to="/super/centers">
                Все {attention.length}
              </Link>
            ) : null}
          </div>
          {loading ? (
            <LoadingState />
          ) : attention.length ? (
            <ul className="sa-rows">
              {attention.slice(0, 6).map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="sa-row-main"
                    onClick={() => navigate(`/super/centers?id=${row.id}`)}
                  >
                    <strong>{row.name}</strong>
                    <span className={row.attention.tone === "expired" ? "is-danger" : undefined}>
                      {row.attention.text}
                    </span>
                  </button>
                  {row.attention.order < 2 ? (
                    <Button
                      className="secondary compact"
                      busy={busyId === row.id}
                      onClick={() => extend(row)}
                    >
                      +30 дней
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Всё в порядке: лицензии действуют, договоры заполнены.</p>
          )}
        </section>

        <section className="card">
          <div className="section-head">
            <h3>Последние действия</h3>
            <Link className="text-action" to="/super/security">
              Журнал
            </Link>
          </div>
          {loading ? (
            <LoadingState />
          ) : events.length ? (
            <ul className="sa-rows">
              {events.map((row) => (
                <li key={row.id}>
                  <div className="sa-row-main">
                    <strong className={isWarning(row.action) ? "is-danger" : undefined}>
                      {actionLabel(row.action)}
                    </strong>
                    <span>{[row.target, row.actor_name].filter(Boolean).join(" · ")}</span>
                  </div>
                  <time dateTime={row.created_at}>{formatWhen(row.created_at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Здесь появятся входы и изменения.</p>
          )}
        </section>
      </div>

      <section className="card">
        <div className="section-head">
          <h3>Учебные центры</h3>
          <input
            className="sa-search"
            type="search"
            value={query}
            aria-label="Поиск центра"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Название, город, договор, телефон"
          />
        </div>
        {loading ? (
          <LoadingState />
        ) : (
          <DataTable
            rows={shown}
            empty={tenants.length ? "Ничего не найдено" : "Центров пока нет. Подключите первый."}
            onRowClick={(row) => navigate(`/super/centers?id=${row.id}`)}
            columns={[
              {
                key: "name",
                title: "Центр",
                render: (row) => (
                  <div className="center-cell">
                    <strong>{row.name}</strong>
                    <span>{[row.city, planName(row.plan, plans)].filter(Boolean).join(" · ")}</span>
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
                key: "licensed_until",
                title: "Оплачено до",
                render: (row) => formatDate(row.licensed_until),
              },
              { key: "student_count", title: "Ученики", align: "right" },
              {
                key: "monthly_price",
                title: "Цена в месяц",
                align: "right",
                render: (row) => money(row.monthly_price, row.currency || "UZS"),
              },
              {
                key: "actions",
                title: "",
                align: "right",
                stopRowClick: true,
                render: (row) => (
                  <Button className="secondary compact" onClick={() => openCenter(row)}>
                    Кабинет
                  </Button>
                ),
              },
            ]}
          />
        )}
        {found.length > shown.length ? (
          <Link className="sa-more" to="/super/centers">
            Показать все: {centersCount(found.length)}
          </Link>
        ) : null}
      </section>
    </div>
  );
}
