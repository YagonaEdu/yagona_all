import { useAsync } from "@/hooks/useAsync";
import { tr } from "@/i18n/studentText";
import { getPayments } from "@/services/parent";
import { formatDate, isPositiveAmount, moneyExact } from "@/utils/format";
import { Badge, CardSkeleton, FxEmpty } from "@/pages/student/fx";
import { IconBook, IconWallet } from "@/pages/student/icons";
import {
  INVOICE_LABELS,
  LoadError,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  SUBSCRIPTION_LABELS,
  useCabinetHeader,
} from "@/pages/student/parts";
import { debtText, firstName, hasDebt, useParentCabinet } from "./parts";

const INVOICE_TONE = { paid: "teal", issued: "amber", partially_paid: "amber", overdue: "red" };
const PAYMENT_TONE = { succeeded: "teal", pending: "amber", failed: "red", refunded: "blue", reversed: "grey" };
const SUB_TONE = { active: "teal", expired: "grey", cancelled: "red" };

function BalanceCard({ debt, invoices }) {
  const unpaid = invoices
    .filter((item) => ["issued", "partially_paid", "overdue"].includes(item.status) && isPositiveAmount(item.balance))
    .sort((a, b) => new Date(a.due_at) - new Date(b.due_at));
  const [amount, unit] = debtText(debt).split(/ (?=[^ ]+$)/);
  return (
    <section className="fp-balance">
      <div className="fp-balance-top">
        <span>{tr("К оплате")}</span>
        <img src="/student/logo-mark.svg" alt="" width="32" height="32" />
      </div>
      <p className="fp-balance-amount">
        {amount} <small>{unit}</small>
      </p>
      <p className={`fp-balance-note${debt.overdue ? " is-overdue" : ""}`}>
        {hasDebt(debt)
          ? tr("{p0}К оплате до {p1}", { p0: debt.overdue ? tr("Есть просроченный счёт · ") : "", p1: formatDate(debt.due_at) })
          : tr("Задолженностей нет")}
      </p>
      {unpaid.length ? (
        <ul className="fp-balance-list">
          {unpaid.slice(0, 3).map((item) => (
            <li key={item.id}>
              <span>{item.description || tr("Счёт № {p0}", { p0: item.number })}</span>
              <b>{moneyExact(item.balance, item.currency)}</b>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="fp-balance-hint">{tr("Оплатить можно в кассе центра — платёж появится в истории автоматически.")}</p>
    </section>
  );
}

function SubscriptionsCard({ subscriptions }) {
  return (
    <section className="sx-card">
      <div className="sx-card-head">
        <h2>{tr("Абонементы")}</h2>
      </div>
      {subscriptions.length ? (
        <ul className="fp-subs">
          {subscriptions.slice(0, 4).map((sub) => (
            <li key={sub.id} className={`fp-sub${sub.status === "active" ? " is-active" : ""}`}>
              <span className="fp-sub-icon">
                <IconBook size={18} />
              </span>
              <span className="sx-row-copy">
                <strong>{sub.plan || tr("Абонемент")}</strong>
                <span>
                  {sub.total_lessons != null
                    ? tr("Осталось {p0} из {p1} уроков", { p0: sub.remaining_lessons ?? 0, p1: sub.total_lessons })
                    : tr("Месячный")}{" "}
                  {tr("· до")} {formatDate(sub.ends_on)}
                </span>
              </span>
              <Badge tone={SUB_TONE[sub.status] || "grey"}>{SUBSCRIPTION_LABELS[sub.status] || sub.status}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <FxEmpty icon={IconBook} title={tr("Абонементов нет")} body={tr("Абонемент оформляет администратор центра.")} />
      )}
    </section>
  );
}

export default function ParentPaymentsPage() {
  const { child } = useParentCabinet();
  const billing = useAsync(() => getPayments(child.id), [child.id]);
  useCabinetHeader(tr("Оплаты"), tr("Оплата обучения: {p0}", { p0: firstName(child.full_name) }));

  if (billing.loading) {
    return (
      <div className="sx-page">
        <div className="fx-grid-2">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
        </div>
        <CardSkeleton lines={5} />
      </div>
    );
  }
  if (billing.error) return <LoadError error={billing.error} onRetry={billing.reload} />;
  const { debt, invoices, payments, subscriptions } = billing.data;

  return (
    <div className="sx-page">
      <div className="fx-grid-2">
        <BalanceCard debt={debt} invoices={invoices} />
        <SubscriptionsCard subscriptions={subscriptions} />
      </div>

      <section className="sx-card sx-table-card">
        <div className="sx-card-head">
          <h2>{tr("Счета")}</h2>
        </div>
        {invoices.length ? (
          <div className="sx-table-wrap">
            <table className="sx-table">
              <thead>
                <tr>
                  <th>{tr("Номер")}</th>
                  <th>{tr("Назначение")}</th>
                  <th>{tr("Срок")}</th>
                  <th>{tr("Сумма")}</th>
                  <th>{tr("Остаток")}</th>
                  <th>{tr("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="pc-nowrap">№ {invoice.number}</td>
                    <td>{invoice.description || tr("Оплата обучения")}</td>
                    <td className="pc-nowrap">{formatDate(invoice.due_at)}</td>
                    <td className="pc-nowrap">{moneyExact(invoice.amount, invoice.currency)}</td>
                    <td className="pc-nowrap">
                      <strong>{isPositiveAmount(invoice.balance) ? moneyExact(invoice.balance, invoice.currency) : "—"}</strong>
                    </td>
                    <td>
                      <Badge tone={INVOICE_TONE[invoice.status] || "grey"}>{INVOICE_LABELS[invoice.status] || invoice.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <FxEmpty icon={IconWallet} title={tr("Счетов нет")} />
        )}
      </section>

      <section className="sx-card sx-table-card">
        <div className="sx-card-head">
          <h2>{tr("История платежей")}</h2>
        </div>
        {payments.length ? (
          <div className="sx-table-wrap">
            <table className="sx-table">
              <thead>
                <tr>
                  <th>{tr("Дата")}</th>
                  <th>{tr("Назначение")}</th>
                  <th>{tr("Способ")}</th>
                  <th>{tr("Сумма")}</th>
                  <th>{tr("Статус")}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="pc-nowrap">{formatDate(payment.paid_at)}</td>
                    <td>
                      <strong>{payment.description || tr("Счёт № {p0}", { p0: payment.invoice_number })}</strong>
                    </td>
                    <td>{PAYMENT_METHOD_LABELS[payment.method] || payment.method}</td>
                    <td className="pc-nowrap">
                      <strong>{moneyExact(payment.amount, payment.currency)}</strong>
                    </td>
                    <td>
                      <Badge tone={PAYMENT_TONE[payment.status] || "grey"}>
                        {PAYMENT_STATUS_LABELS[payment.status] || payment.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <FxEmpty icon={IconWallet} title={tr("Платежей пока нет")} />
        )}
      </section>
    </div>
  );
}
