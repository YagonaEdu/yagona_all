/*
 * Payments («Оплаты»): what came in during a period, who owes, and every student's
 * invoices. Logic lives in ./billing/billingModel.js, panels in ./billing/BillingSheets.jsx,
 * styles in styles/reception-figma.css (.bl-*).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, Button, DataTable } from "@/components/ui";
import { currentMembership } from "@/services/auth";
import { t } from "@/i18n";
import { formatDate, formatUzPhone, formatWhen, money, today } from "@/utils/format";
import {
  IconCalendar,
  IconCard,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconPlus,
  IconReceipt,
  IconRefresh,
  IconSearch,
  IconUsers,
  IconWallet,
} from "@/pages/education-admin/resepshen_yagona/rxIcons";
import {
  PAYMENT_METHODS,
  STATUS_LABELS,
  STATUS_TABS,
  buildStudentRows,
  fetchAll,
  groupCollection,
  incomeSeries,
  methodLabel,
  periodRange,
  periodTitle,
  periodTotals,
  shiftAnchor,
} from "./billing/billingModel";
import { IncomeChart, StatusPill } from "./billing/BillingParts";
import { InvoiceSheet, PaymentSheet, StudentBillingSheet } from "./billing/BillingSheets";

const PERIODS = [
  ["today", "aBill.today"],
  ["week", "aBill.week"],
  ["month", "aBill.month"],
  ["custom", "aBill.period"],
];
const EMPTY_DATA = { students: [], invoices: [], payments: [], groups: [], courses: [], enrollments: [] };
const PAGE = 50;
const STATUS_ORDER = { overdue: 0, debt: 1, partially_paid: 2, paid: 3 };

function Kpi({ icon: Icon, tone, label, value, hint, danger }) {
  return (
    <article className="bl-kpi">
      <span className="bl-kpi-label">{label}</span>
      <span className={`bl-kpi-icon is-${tone}`} aria-hidden="true">
        <Icon size={20} />
      </span>
      <strong className={danger ? "is-red" : ""}>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}

function LoadingRows({ count }) {
  return (
    <div className="bl-skeleton is-card" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

export default function BillingPage() {
  const canWrite = ["owner", "admin", "accountant"].includes(currentMembership()?.role);
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [toast, setToast] = useState("");

  const [preset, setPreset] = useState("month");
  const [anchor, setAnchor] = useState(today());
  const [customFrom, setCustomFrom] = useState(today());
  const [customTo, setCustomTo] = useState(today());

  const [tab, setTab] = useState("");
  const [search, setSearch] = useState("");
  const [groupId, setGroupId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [method, setMethod] = useState("");
  const [limit, setLimit] = useState(PAGE);

  // One panel at a time: { kind: "payment" | "invoice" | "student", student?, invoice?, back?, thenPay? }.
  const [panel, setPanel] = useState(null);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const [students, invoices, payments, groups, courses, enrollments] = await Promise.all(
        ["/students", "/invoices", "/payments", "/groups", "/courses", "/enrollments"].map(fetchAll),
      );
      setData({ students, invoices, payments, groups, courses, enrollments });
    } catch (err) {
      setLoadError(err.message || "");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(""), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const range = useMemo(() => periodRange(preset, anchor, customFrom, customTo), [preset, anchor, customFrom, customTo]);
  const rows = useMemo(() => buildStudentRows(data), [data]);
  const rowsById = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const totals = useMemo(
    () => periodTotals({ payments: data.payments, invoices: data.invoices, rows, range }),
    [data.payments, data.invoices, rows, range],
  );
  const series = useMemo(() => incomeSeries(data.payments, range), [data.payments, range]);
  const byGroup = useMemo(() => groupCollection(rows).slice(0, 6), [rows]);
  const debtors = useMemo(() => rows.filter((row) => row.debt > 0).sort((a, b) => b.debt - a.debt).slice(0, 5), [rows]);
  const currency = rows[0]?.currency || "UZS";

  const recent = useMemo(
    () =>
      rows
        .flatMap((row) => row.history.map((item) => ({ ...item, row })))
        .sort((a, b) => new Date(b.payment.paid_at) - new Date(a.payment.paid_at))
        .slice(0, 6),
    [rows],
  );

  // Every filter except the status tab; the tab counts follow them.
  const narrowed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return rows.filter((row) => {
      if (groupId && row.groupId !== groupId) return false;
      if (courseId && row.courseId !== courseId) return false;
      if (method && !row.history.some((item) => item.payment.method === method)) return false;
      if (q) {
        const phone = String(row.student.phone || "").replace(/\D/g, "");
        if (!row.student.full_name.toLowerCase().includes(q) && !(digits && phone.includes(digits))) return false;
      }
      return true;
    });
  }, [rows, search, groupId, courseId, method]);

  const tabCounts = useMemo(() => {
    const counts = { "": narrowed.length };
    narrowed.forEach((row) => {
      counts[row.status] = (counts[row.status] || 0) + 1;
    });
    return counts;
  }, [narrowed]);

  // Most urgent first: overdue, then by the size of the debt.
  const listed = useMemo(
    () =>
      narrowed
        .filter((row) => !tab || row.status === tab)
        .sort(
          (a, b) =>
            STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
            b.debt - a.debt ||
            a.student.full_name.localeCompare(b.student.full_name, "ru"),
        ),
    [narrowed, tab],
  );

  useEffect(() => setLimit(PAGE), [tab, search, groupId, courseId, method]);

  const filtersOn = Boolean(search || groupId || courseId || method);
  const isCurrent = preset === "custom" || periodRange(preset, today()).from === range.from;

  function openStudent(id) {
    setPanel({ kind: "student", student: id });
  }

  function saved(message) {
    setPanel(null);
    setToast(message);
    load();
  }

  async function exportExcel() {
    const { downloadExcel, excelStamp } = await import("@/utils/exportExcel");
    downloadExcel(`payments_${excelStamp()}`, listed, [
      { key: "name", title: t("aBill.student"), value: (row) => row.student.full_name },
      { key: "phone", title: t("aBill.phone"), value: (row) => row.student.phone || "" },
      { key: "group", title: t("aBill.group"), value: (row) => row.groupName },
      { key: "course", title: t("aBill.course"), value: (row) => row.courseName },
      { key: "charged", title: t("aBill.charged"), value: (row) => row.charged },
      { key: "paid", title: t("aBill.stPaid"), value: (row) => row.paid },
      { key: "debt", title: t("aBill.stDebt"), value: (row) => row.debt },
      { key: "status", title: t("aBill.status"), value: (row) => STATUS_LABELS[row.status] || row.status },
      { key: "last", title: t("aBill.lastPayment"), value: (row) => (row.lastPayment ? formatDate(row.lastPayment.paid_at) : "") },
    ]);
  }

  const columns = [
    {
      key: "student",
      title: t("aBill.student"),
      render: (row) => (
        <div className="person">
          <Avatar name={row.student.full_name} />
          <div className="person-copy">
            <strong className="bl-name">{row.student.full_name}</strong>
            <span className="muted">{formatUzPhone(row.student.phone) || "—"}</span>
          </div>
        </div>
      ),
    },
    {
      key: "group",
      title: t("aBill.groupCourse"),
      className: "col-p2",
      render: (row) =>
        row.groupName ? (
          <div className="cell-stack">
            <span className="cell-line">
              <span>{row.groupName}</span>
            </span>
            <span className="muted">{row.courseName || "—"}</span>
          </div>
        ) : (
          <span className="muted">{t("aBill.noGroup")}</span>
        ),
    },
    {
      key: "paid",
      title: t("aBill.stPaid"),
      className: "col-p1",
      render: (row) => (
        <div className="bl-progress-cell">
          <span>{t("aBill.paidOf", { paid: money(row.paid, row.currency), total: money(row.charged, row.currency) })}</span>
          <i aria-hidden="true">
            <i style={{ width: `${row.charged ? Math.min(100, (row.paid / row.charged) * 100) : 0}%` }} />
          </i>
        </div>
      ),
    },
    {
      key: "debt",
      title: t("aBill.stDebt"),
      render: (row) =>
        row.debt > 0 ? (
          <div className="cell-stack">
            <strong className="bl-debt">{money(row.debt, row.currency)}</strong>
            <span className={`muted${row.overdueDays ? " is-red" : ""}`}>
              {row.overdueDays ? t("aBill.overdueFor", { days: row.overdueDays }) : t("aBill.dueBy", { date: formatDate(row.nextDue) })}
            </span>
          </div>
        ) : (
          <span className="muted">—</span>
        ),
    },
    {
      key: "last",
      title: t("aBill.lastPayment"),
      className: "col-p3",
      render: (row) =>
        row.lastPayment ? (
          <div className="cell-stack">
            <span>{formatDate(row.lastPayment.paid_at)}</span>
            <span className="muted">{methodLabel(row.lastPayment.method)}</span>
          </div>
        ) : (
          <span className="muted">—</span>
        ),
    },
    { key: "status", title: t("aBill.status"), render: (row) => <StatusPill status={row.status} /> },
    {
      key: "action",
      title: "",
      stopRowClick: true,
      render: (row) =>
        canWrite && row.debt > 0 ? (
          <Button variant="secondary" className="is-sm" onClick={() => setPanel({ kind: "payment", student: row.id })}>
            {t("aBill.take")}
          </Button>
        ) : (
          <button type="button" className="rx-link" onClick={() => openStudent(row.id)}>
            {t("aBill.details")}
          </button>
        ),
    },
  ];

  const detail = panel?.kind === "student" ? rowsById.get(panel.student) : null;

  return (
    <div className="bl-page">
      <header className="rx-hero bl-hero">
        <div>
          <h1>{t("aBill.pageTitle")}</h1>
          <p className="lead">{t("aBill.pageLead")}</p>
        </div>
        <div className="rx-hero-actions">
          <Button variant="secondary" onClick={exportExcel} disabled={!listed.length}>
            <IconDownload size={18} /> Excel
          </Button>
          {canWrite ? (
            <>
              <Button variant="secondary" onClick={() => setPanel({ kind: "invoice" })}>
                <IconReceipt size={18} /> {t("aBill.newInvoice")}
              </Button>
              <Button onClick={() => setPanel({ kind: "payment" })}>
                <IconPlus size={18} /> {t("aBill.takePayment")}
              </Button>
            </>
          ) : null}
        </div>
      </header>

      <div className="bl-period" role="group" aria-label={t("aBill.period")}>
        <div className="bl-seg">
          {PERIODS.map(([value, key]) => (
            <button key={value} type="button" className={preset === value ? "is-on" : ""} aria-pressed={preset === value} onClick={() => setPreset(value)}>
              {t(key)}
            </button>
          ))}
        </div>
        {preset === "custom" ? (
          <div className="bl-period-dates">
            <label>
              <span>{t("aBill.from")}</span>
              <input type="date" value={customFrom} max={customTo} onChange={(e) => setCustomFrom(e.target.value)} />
            </label>
            <label>
              <span>{t("aBill.to")}</span>
              <input type="date" value={customTo} min={customFrom} onChange={(e) => setCustomTo(e.target.value)} />
            </label>
          </div>
        ) : (
          <div className="bl-period-nav">
            <button type="button" className="bl-icon-btn" aria-label={t("aBill.prevPeriod")} onClick={() => setAnchor(shiftAnchor(preset, anchor, -1))}>
              <IconChevronLeft size={18} />
            </button>
            <strong>{periodTitle(preset, range)}</strong>
            <button type="button" className="bl-icon-btn" aria-label={t("aBill.nextPeriod")} onClick={() => setAnchor(shiftAnchor(preset, anchor, 1))}>
              <IconChevronRight size={18} />
            </button>
            {!isCurrent ? (
              <button type="button" className="rx-link" onClick={() => setAnchor(today())}>
                {t("aBill.backToToday")}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {loadError ? (
        <div className="bl-alert" role="alert">
          <span>
            {t("aBill.loadFailed")}
            {loadError ? `: ${loadError}` : ""}
          </span>
          <Button variant="secondary" className="is-sm" onClick={load}>
            <IconRefresh size={16} /> {t("aBill.retry")}
          </Button>
        </div>
      ) : null}

      <section className={`bl-kpis${loading ? " is-loading" : ""}`} aria-busy={loading}>
        <Kpi
          icon={IconWallet}
          tone="teal"
          label={t("aBill.kCollected")}
          value={money(totals.collected, currency)}
          hint={t("aBill.kCollectedHint", { count: totals.collectedCount, avg: money(totals.average, currency) })}
        />
        <Kpi
          icon={IconCard}
          tone={totals.debt > 0 ? "red" : "gray"}
          danger={totals.debt > 0}
          label={t("aBill.kDebt")}
          value={money(totals.debt, currency)}
          hint={t("aBill.kDebtHint", { count: totals.debtors })}
        />
        <Kpi
          icon={IconCalendar}
          tone="amber"
          label={t("aBill.kExpected")}
          value={money(totals.expected, currency)}
          hint={t("aBill.kExpectedHint")}
        />
        <Kpi
          icon={IconPlus}
          tone="blue"
          label={t("aBill.kToday")}
          value={money(totals.today, currency)}
          hint={t("aBill.kTodayHint", { count: totals.todayCount })}
        />
      </section>

      <div className="bl-row">
        <section className="rx-card bl-chart-card">
          <div className="rx-card-head">
            <div>
              <h2>{t("aBill.chartTitle")}</h2>
              <p>{t("aBill.chartHint")}</p>
            </div>
          </div>
          {/* While loading, grey bars: «0 сум, no payments» would be a false answer. */}
          {loading ? <LoadingRows count={4} /> : <IncomeChart points={series} currency={currency} />}
        </section>

        <section className="rx-card bl-side-card">
          <div className="rx-card-head">
            <div>
              <h2>{t("aBill.debtors")}</h2>
              <p>{t("aBill.debtorsHint")}</p>
            </div>
            {totals.debtors ? (
              <button type="button" className="rx-link" onClick={() => setTab(tabCounts.overdue ? "overdue" : "debt")}>
                {t("aBill.showDebtors")}
              </button>
            ) : null}
          </div>
          {loading ? (
            <LoadingRows count={4} />
          ) : debtors.length ? (
            <ul className="bl-people">
              {debtors.map((row) => (
                <li key={row.id}>
                  <button type="button" onClick={() => openStudent(row.id)}>
                    <Avatar name={row.student.full_name} />
                    <span className="bl-people-copy">
                      <strong>{row.student.full_name}</strong>
                      <small className={row.overdueDays ? "is-red" : ""}>
                        {row.overdueDays ? t("aBill.overdueFor", { days: row.overdueDays }) : row.groupName || t("aBill.noGroup")}
                      </small>
                    </span>
                    <b className="bl-debt">{money(row.debt, row.currency)}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bl-quiet">{t("aBill.noDebtors")}</p>
          )}
        </section>
      </div>

      <section className="rx-card bl-list" aria-busy={loading}>
        <div className="rx-card-head">
          <div>
            <h2>{t("aBill.listTitle")}</h2>
            <p>{loading ? " " : t("aBill.shown", { count: listed.length })}</p>
          </div>
        </div>

        <div className="bl-tabs" role="tablist" aria-label={t("aBill.paymentStatus")}>
          {STATUS_TABS.map((value) => (
            <button
              key={value || "all"}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={`${tab === value ? "is-on" : ""}${value ? ` is-${value}` : ""}`}
              onClick={() => setTab(value)}
            >
              {value ? STATUS_LABELS[value] : t("aBill.tabAll")}
              {loading ? null : <span>{tabCounts[value] || 0}</span>}
            </button>
          ))}
        </div>

        <div className="bl-toolbar">
          <label className="bl-search">
            <IconSearch size={18} />
            <input type="search" value={search} placeholder={t("aBill.searchStudent")} aria-label={t("aBill.search")} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <select value={groupId} aria-label={t("aBill.group")} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{t("aBill.allGroups")}</option>
            {data.groups.map((item) => (
              <option key={item.id} value={String(item.id)}>
                {item.name}
              </option>
            ))}
          </select>
          <select value={courseId} aria-label={t("aBill.course")} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">{t("aBill.allCourses")}</option>
            {data.courses.map((item) => (
              <option key={item.id} value={String(item.id)}>
                {item.name}
              </option>
            ))}
          </select>
          <select value={method} aria-label={t("aBill.paymentMethod")} onChange={(e) => setMethod(e.target.value)}>
            <option value="">{t("aBill.allMethods")}</option>
            {PAYMENT_METHODS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          {filtersOn ? (
            <button
              type="button"
              className="rx-link"
              onClick={() => {
                setSearch("");
                setGroupId("");
                setCourseId("");
                setMethod("");
              }}
            >
              {t("aBill.resetFilters")}
            </button>
          ) : null}
        </div>

        {loading ? (
          <div className="bl-skeleton" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} />
            ))}
          </div>
        ) : !rows.length ? (
          <div className="bl-empty">
            <span className="bl-empty-icon" aria-hidden="true">
              <IconReceipt size={24} />
            </span>
            <strong>{t("aBill.emptyTitle")}</strong>
            <p>{t("aBill.emptyBody")}</p>
            {canWrite ? <Button onClick={() => setPanel({ kind: "invoice" })}>{t("aBill.newInvoice")}</Button> : null}
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={listed.slice(0, limit)} empty={t("aBill.nothingMatches")} onRowClick={(row) => openStudent(row.id)} />
            {listed.length > limit ? (
              <div className="bl-more">
                <Button variant="secondary" onClick={() => setLimit((n) => n + PAGE)}>
                  {t("aBill.showMore", { count: listed.length - limit })}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </section>

      <div className="bl-row is-even">
        <section className="rx-card">
          <div className="rx-card-head">
            <div>
              <h2>{t("aBill.byGroupTitle")}</h2>
              <p>{t("aBill.byGroupHint")}</p>
            </div>
            <span className="bl-head-icon" aria-hidden="true">
              <IconUsers size={18} />
            </span>
          </div>
          {loading ? (
            <LoadingRows count={3} />
          ) : byGroup.length ? (
            <ul className="bl-groups">
              {byGroup.map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => setGroupId(item.id)} title={t("aBill.group")}>
                    <span className="bl-groups-top">
                      <strong>{item.name}</strong>
                      <b>{item.pct}%</b>
                    </span>
                    <i aria-hidden="true">
                      <i style={{ width: `${item.pct}%` }} className={item.pct < 50 ? "is-low" : ""} />
                    </i>
                    <small>
                      {t("aBill.paidOf", { paid: money(item.paid, currency), total: money(item.charged, currency) })}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bl-quiet">{t("aBill.noGroupData")}</p>
          )}
        </section>

        <section className="rx-card">
          <div className="rx-card-head">
            <div>
              <h2>{t("aBill.recentPayments")}</h2>
              <p>{t("aBill.recentHint")}</p>
            </div>
          </div>
          {loading ? (
            <LoadingRows count={3} />
          ) : recent.length ? (
            <ul className="bl-people">
              {recent.map(({ payment, invoice, row }) => (
                <li key={payment.id}>
                  <button type="button" onClick={() => openStudent(row.id)}>
                    <Avatar name={row.student.full_name} />
                    <span className="bl-people-copy">
                      <strong>{row.student.full_name}</strong>
                      <small>
                        {formatWhen(payment.paid_at)} · {methodLabel(payment.method)}
                      </small>
                    </span>
                    <b className="bl-plus">+{money(payment.amount, invoice.currency)}</b>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="bl-quiet">{t("aBill.noPaymentsYet")}</p>
          )}
        </section>
      </div>

      {toast ? (
        <div className="bl-toast" role="status">
          {toast}
        </div>
      ) : null}

      {panel?.kind === "payment" ? (
        <PaymentSheet
          students={data.students}
          rowsById={rowsById}
          initialStudent={panel.student || ""}
          initialInvoice={panel.invoice || ""}
          onClose={() => setPanel(panel.back || null)}
          onSaved={saved}
          onNeedInvoice={(student) => setPanel({ kind: "invoice", student, thenPay: true })}
        />
      ) : null}

      {panel?.kind === "invoice" ? (
        <InvoiceSheet
          students={data.students}
          initialStudent={panel.student || ""}
          onClose={() => setPanel(null)}
          onSaved={async (message, created, student) => {
            setToast(message);
            await load();
            setPanel(panel.thenPay ? { kind: "payment", student, invoice: String(created.id) } : null);
          }}
        />
      ) : null}

      {detail ? (
        <StudentBillingSheet
          row={detail}
          onClose={() => setPanel(null)}
          onTakePayment={(student, invoice) => {
            if (canWrite) setPanel({ kind: "payment", student, invoice, back: { kind: "student", student } });
          }}
          onNewInvoice={(student) => {
            if (canWrite) setPanel({ kind: "invoice", student });
          }}
        />
      ) : null}
    </div>
  );
}
