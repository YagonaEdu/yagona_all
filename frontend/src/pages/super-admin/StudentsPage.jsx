import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Banner,
  Badge,
  Button,
  DataTable,
  Field,
  PageHeader,
  TextAction,
} from "@/components/ui";
import { STUDENT_STATUS_LABELS } from "@/constants";
import {
  enterEducationCenter,
  listPlatformStudents,
  listPlatformTenants,
  pagePlatformStudents,
  platformStudentsSummary,
} from "@/services/tenant";
import { buildQuery } from "@/services/api/paginate";
import { formatDate, pluralRu } from "@/utils/format";
import { educationHomePath } from "@/utils/routes";
import { Figures, LoadingState } from "./saUi";

const subStatusLabel = {
  active: "активен",
  expired: "истёк",
  cancelled: "отменён",
};

function DetailRow({ label, children }) {
  return (
    <div className="detail-row">
      <dt>{label}</dt>
      <dd>{children || "—"}</dd>
    </div>
  );
}

function activeSubscription(row) {
  return (row.subscriptions || []).find((item) => item.status === "active") || null;
}

export default function PlatformStudentsPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState([]);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [tenant, setTenant] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [subFilter, setSubFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const filters = useMemo(
    () => ({
      page_size: 100,
      tenant,
      status,
      search,
      has_active_subscription: subFilter === "active" ? "true" : "",
      has_expired_subscription: subFilter === "expired" ? "true" : "",
      has_subscription: subFilter === "none" ? "false" : "",
    }),
    [tenant, status, search, subFilter],
  );

  useEffect(() => {
    listPlatformTenants().then(setTenants, (err) => setError(err.message));
  }, []);

  useEffect(() => {
    let stale = false;
    platformStudentsSummary(tenant).then(
      (answer) => !stale && setSummary(answer),
      (err) => !stale && setError(err.message),
    );
    return () => {
      stale = true;
    };
  }, [tenant]);

  useEffect(() => setPage(1), [filters]);

  useEffect(() => {
    // An answer to an older search must not replace the newer one.
    let stale = false;
    pagePlatformStudents({ ...filters, page })
      .then(
        (answer) => {
          if (stale) return;
          setError("");
          setTotal(answer.count);
          setRows((prev) => (page > 1 ? [...prev, ...answer.results] : answer.results));
        },
        (err) => !stale && setError(err.message),
      )
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [filters, page]);

  useEffect(() => {
    if (!selected) return undefined;
    function onKey(event) {
      if (event.key === "Escape") setSelected(null);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  const hasFilters = Boolean(tenant || status || search || subFilter !== "all");

  function resetFilters() {
    setTenant("");
    setStatus("");
    setSearch("");
    setSearchInput("");
    setSubFilter("all");
  }

  function openCenter(row) {
    const center = tenants.find((item) => String(item.id) === String(row.tenant_id));
    if (!center?.slug) {
      setError("Не удалось открыть кабинет центра.");
      return;
    }
    enterEducationCenter(center.id, center.slug);
    navigate(educationHomePath(center.slug));
  }

  async function exportExcel() {
    if (!rows.length) {
      setError("Нет данных для экспорта — измените фильтры.");
      return;
    }
    setError("");
    setExporting(true);
    try {
      const { downloadExcel, excelStamp } = await import("@/utils/exportExcel");
      // The file holds every student the filters match, not only the ones on screen.
      const all = await listPlatformStudents(
        buildQuery({ ...filters, page_size: 500 }).slice(1),
      );
      downloadExcel(`yagona-ucheniki_${excelStamp()}.xlsx`, all, [
        { key: "tenant_name", title: "Центр" },
        { key: "full_name", title: "Ученик" },
        { key: "phone", title: "Телефон" },
        { key: "email", title: "Email" },
        {
          key: "status",
          title: "Статус",
          value: (row) => STUDENT_STATUS_LABELS[row.status] || row.status || "",
        },
        {
          key: "active_subscription_count",
          title: "Активных абонементов",
          value: (row) => row.active_subscription_count ?? 0,
        },
        {
          key: "subscription_count",
          title: "Всего абонементов",
          value: (row) => row.subscription_count ?? 0,
        },
        {
          key: "active_until",
          title: "Действует до",
          value: (row) => (row.active_until ? formatDate(row.active_until) : ""),
        },
        {
          key: "active_plan",
          title: "Текущий абонемент",
          value: (row) => activeSubscription(row)?.plan_name || "",
        },
        {
          key: "subscriptions",
          title: "Все абонементы",
          value: (row) =>
            (row.subscriptions || [])
              .map((item) => {
                const lessons =
                  item.total_lessons != null
                    ? `${item.remaining_lessons ?? 0}/${item.total_lessons} ур.`
                    : "по дате";
                return `${item.plan_name} (${subStatusLabel[item.status] || item.status}, ${formatDate(item.starts_on)}—${formatDate(item.ends_on)}, ${lessons})`;
              })
              .join("; "),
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
        title="Ученики"
        subtitle="Общий реестр по всем центрам."
        actions={
          <Button
            className="secondary"
            busy={exporting}
            disabled={!rows.length}
            onClick={exportExcel}
          >
            Скачать Excel
          </Button>
        }
      />
      <Banner>{error}</Banner>
      <Figures
        loading={!summary}
        items={[
          { label: tenant ? "Ученики центра" : "Всего учеников", value: summary?.students },
          { label: "Активные", value: summary?.active },
          { label: "С абонементом", value: summary?.with_active_subscription },
          { label: "Абонемент истёк", value: summary?.expired_subscription },
        ]}
      />

      <section className="card">
        <div className="sa-toolbar">
          <div className="sa-filters">
            <input
              className="sa-search"
              type="search"
              aria-label="Поиск ученика"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Имя, телефон или email"
            />
            <select
              aria-label="Учебный центр"
              value={tenant}
              onChange={(event) => setTenant(event.target.value)}
            >
              <option value="">Все центры</option>
              {tenants.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Статус ученика"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">Все статусы</option>
              <option value="active">Активные</option>
              <option value="inactive">Неактивные</option>
              <option value="archived">Архив</option>
            </select>
            <select
              aria-label="Абонемент"
              value={subFilter}
              onChange={(event) => setSubFilter(event.target.value)}
            >
              <option value="all">Любой абонемент</option>
              <option value="active">Действует</option>
              <option value="expired">Истёк</option>
              <option value="none">Без абонемента</option>
            </select>
          </div>
          <div className="sa-foot-note">
            <span>
              {loading ? "" : pluralRu(total, ["ученик", "ученика", "учеников"])}
            </span>
            {hasFilters ? <TextAction onClick={resetFilters}>Сбросить фильтры</TextAction> : null}
          </div>
        </div>
        {loading ? (
          <LoadingState />
        ) : (
          <DataTable
            rows={rows}
            empty={
              hasFilters
                ? "Ничего не найдено — сбросьте фильтры"
                : "Учеников пока нет"
            }
            onRowClick={setSelected}
            columns={[
              {
                key: "full_name",
                title: "Ученик",
                render: (row) => (
                  <div className="center-cell">
                    <strong>{row.full_name}</strong>
                    <span>{row.email || row.phone || "без контакта"}</span>
                  </div>
                ),
              },
              {
                key: "tenant_name",
                title: "Центр",
                render: (row) => row.tenant_name || "—",
              },
              {
                key: "phone",
                title: "Телефон",
                render: (row) => row.phone || "—",
              },
              {
                key: "status",
                title: "Статус",
                render: (row) => (
                  <Badge
                    value={row.status}
                    label={STUDENT_STATUS_LABELS[row.status] || row.status}
                  />
                ),
              },
              {
                key: "subscription",
                title: "Абонемент",
                render: (row) => {
                  const active = activeSubscription(row);
                  if (active) {
                    return (
                      <div className="center-cell">
                        <strong>{active.plan_name}</strong>
                        <span>до {formatDate(active.ends_on)}</span>
                      </div>
                    );
                  }
                  if (row.subscription_count) {
                    return (
                      <div className="center-cell">
                        <strong>Нет активного</strong>
                        <span>{row.subscription_count} в истории</span>
                      </div>
                    );
                  }
                  return "—";
                },
              },
              {
                key: "actions",
                title: "",
                stopRowClick: true,
                render: (row) => (
                  <div className="table-actions">
                    <Button type="button" className="secondary compact" onClick={() => openCenter(row)}>
                      Кабинет
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        )}
        {rows.length < total ? (
          <button type="button" className="sa-more" onClick={() => setPage((value) => value + 1)}>
            Показать ещё ({total - rows.length})
          </button>
        ) : null}
      </section>

      {selected ? (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Карточка ученика">
          <button
            type="button"
            className="overlay-backdrop"
            aria-label="Закрыть"
            onClick={() => setSelected(null)}
          />
          <aside className="sheet sheet-detail">
            <div className="sheet-head">
              <div>
                <h2>{selected.full_name}</h2>
                <p className="muted">{selected.tenant_name}</p>
              </div>
              <button
                type="button"
                className="sheet-close"
                onClick={() => setSelected(null)}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>

            <div className="sheet-body">
              <div className="detail-badges">
                <Badge
                  value={selected.status}
                  label={STUDENT_STATUS_LABELS[selected.status] || selected.status}
                />
                <span className="status">
                  {selected.active_subscription_count
                    ? `${selected.active_subscription_count} активн. абонемент`
                    : "без активного абонемента"}
                </span>
              </div>

              <div className="detail-quick">
                <div>
                  <span>Телефон</span>
                  <strong>{selected.phone || "—"}</strong>
                </div>
                <div>
                  <span>Email</span>
                  <strong>{selected.email || "—"}</strong>
                </div>
                <div>
                  <span>Действует до</span>
                  <strong>{formatDate(selected.active_until)}</strong>
                </div>
              </div>

              <section className="detail-section">
                <h3>Центр</h3>
                <dl className="detail-list">
                  <DetailRow label="Название">{selected.tenant_name}</DetailRow>
                  <DetailRow label="Абонементы">
                    {selected.active_subscription_count} активн. / {selected.subscription_count} всего
                  </DetailRow>
                </dl>
              </section>

              <section className="detail-section">
                <h3>Абонементы</h3>
                {(selected.subscriptions || []).length ? (
                  <ul className="doc-list">
                    {selected.subscriptions.map((item) => (
                      <li key={item.id}>
                        <div>
                          <strong>{item.plan_name}</strong>
                          <span>
                            {subStatusLabel[item.status] || item.status} ·{" "}
                            {formatDate(item.starts_on)} — {formatDate(item.ends_on)}
                            {item.total_lessons != null
                              ? ` · ${item.remaining_lessons ?? 0}/${item.total_lessons} уроков`
                              : ""}
                          </span>
                        </div>
                        <Badge
                          value={item.status}
                          label={subStatusLabel[item.status] || item.status}
                        />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="empty">Абонементов нет</p>
                )}
              </section>
            </div>

            <div className="sheet-foot detail-foot">
              <div className="detail-foot-main">
                <Button type="button" onClick={() => openCenter(selected)}>
                  Открыть кабинет центра
                </Button>
                <Button type="button" className="secondary" onClick={() => setSelected(null)}>
                  Закрыть
                </Button>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
