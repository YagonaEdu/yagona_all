/* Side panels of the payments page: take a payment, issue an invoice, a student's billing card. */
import { useEffect, useMemo, useState } from "react";
import { Avatar, Button, CloseButton, MoneyInput } from "@/components/ui";
import { api } from "@/services/api/client";
import { t } from "@/i18n";
import { formatDate, formatUzPhone, formatWhen, money, priceToApi, today } from "@/utils/format";
import { IconCard, IconReceipt } from "@/pages/education-admin/resepshen_yagona/rxIcons";
import { StatusPill, StudentPicker } from "./BillingParts";
import { PAYMENT_METHODS, idempotencyKey, invoiceBalance, isOverdueInvoice, methodLabel } from "./billingModel";

function Sheet({ title, subtitle, onClose, busy, wide, children, foot }) {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="overlay-backdrop" aria-label={t("aBill.close")} onClick={() => !busy && onClose()} />
      <div className={`sheet bl-sheet${wide ? " sheet-wide" : ""}`}>
        <div className="sheet-head">
          <div>
            <h2>{title}</h2>
            {subtitle ? <p className="muted">{subtitle}</p> : null}
          </div>
          <CloseButton onClick={onClose} disabled={busy} />
        </div>
        {children}
        {foot ? <div className="sheet-foot bl-sheet-foot">{foot}</div> : null}
      </div>
    </div>
  );
}

function FieldBlock({ label, children }) {
  return (
    <div className="bl-field">
      <span className="bl-field-label">{label}</span>
      {children}
    </div>
  );
}

function invoiceState(invoice) {
  if (invoiceBalance(invoice) <= 0) return "paid";
  if (isOverdueInvoice(invoice)) return "overdue";
  return Number(invoice.paid_amount) > 0 ? "partially_paid" : "debt";
}

/** Take a payment against one of the student's open invoices. */
export function PaymentSheet({ students, rowsById, initialStudent = "", initialInvoice = "", onClose, onSaved, onNeedInvoice }) {
  const [studentId, setStudentId] = useState(initialStudent);
  const [invoiceId, setInvoiceId] = useState(initialInvoice);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [paidAt, setPaidAt] = useState(`${today()}T${new Date().toTimeString().slice(0, 5)}`);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const open = useMemo(() => rowsById.get(String(studentId))?.openInvoices || [], [rowsById, studentId]);
  const invoice = open.find((item) => String(item.id) === String(invoiceId)) || null;
  const balance = invoice ? Math.floor(invoiceBalance(invoice)) : 0;

  // The oldest open invoice is the usual one, and its balance the usual amount.
  useEffect(() => {
    if (!open.some((item) => String(item.id) === String(invoiceId))) setInvoiceId(open[0] ? String(open[0].id) : "");
  }, [open, invoiceId]);
  useEffect(() => {
    setAmount(invoice ? String(Math.floor(invoiceBalance(invoice))) : "");
  }, [invoice]);

  async function submit(event) {
    event.preventDefault();
    setError("");
    const value = priceToApi(amount);
    if (!invoice) return setError(t("aBill.chooseAnInvoice"));
    if (!value || Number(value) <= 0) return setError(t("aBill.enterAnAmountAbove"));
    setSaving(true);
    try {
      await api.post("/payments", {
        invoice: invoice.id,
        amount: value,
        method,
        paid_at: new Date(paidAt).toISOString(),
        note: note.trim(),
        idempotency_key: idempotencyKey(),
      });
      onSaved(t("aBill.paymentAdded"));
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  const student = students.find((item) => String(item.id) === String(studentId));
  const typed = Number(priceToApi(amount)) || 0;
  return (
    <Sheet
      title={t("aBill.takePayment")}
      subtitle={t("aBill.recordIncomeAgainstA")}
      onClose={onClose}
      busy={saving}
      foot={
        <>
          <span className="bl-foot-sum">
            {invoice && typed > 0 ? t("aBill.payingFor", { amount: money(typed, invoice.currency), name: student?.full_name || "" }) : ""}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t("aBill.cancel")}
          </Button>
          <Button type="submit" form="bl-pay-form" busy={saving} disabled={!invoice}>
            {t("aBill.savePayment")}
          </Button>
        </>
      }
    >
      <form id="bl-pay-form" className="sheet-body bl-form" onSubmit={submit}>
        {error ? <p className="bl-error" role="alert">{error}</p> : null}
        <FieldBlock label={t("aBill.student")}>
          <StudentPicker students={students} value={studentId} onChange={setStudentId} autoFocus={!initialStudent} />
        </FieldBlock>

        {studentId ? (
          <FieldBlock label={t("aBill.chooseInvoice")}>
            {open.length ? (
              <div className="bl-choice-list" role="radiogroup" aria-label={t("aBill.chooseInvoice")}>
                {open.map((item) => {
                  const on = String(item.id) === String(invoiceId);
                  return (
                    <label key={item.id} className={`bl-choice${on ? " is-on" : ""}`}>
                      <input type="radio" name="bl-invoice" value={item.id} checked={on} onChange={() => setInvoiceId(String(item.id))} />
                      <span className="bl-choice-copy">
                        <strong>{item.description || item.number}</strong>
                        <small>
                          {item.number} ·{" "}
                          <span className={isOverdueInvoice(item) ? "is-red" : ""}>{t("aBill.dueBy", { date: formatDate(item.due_at) })}</span>
                        </small>
                      </span>
                      <b>{money(invoiceBalance(item), item.currency)}</b>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="bl-callout">
                <p>{t("aBill.theStudentHasNo")}</p>
                <Button variant="secondary" onClick={() => onNeedInvoice(studentId)}>
                  {t("aBill.newInvoice")}
                </Button>
              </div>
            )}
          </FieldBlock>
        ) : null}

        {invoice ? (
          <>
            <div className="bl-form-row">
              <FieldBlock label={t("aBill.amount")}>
                <MoneyInput required value={amount} currency={invoice.currency} onChange={setAmount} />
                {typed !== balance ? (
                  <button type="button" className="bl-chip-link" onClick={() => setAmount(String(balance))}>
                    {t("aBill.wholeBalance")}: {money(balance, invoice.currency)}
                  </button>
                ) : null}
              </FieldBlock>
              <FieldBlock label={t("aBill.paymentDate")}>
                <input type="datetime-local" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
              </FieldBlock>
            </div>
            <FieldBlock label={t("aBill.paymentMethod")}>
              <div className="bl-seg" role="radiogroup" aria-label={t("aBill.paymentMethod")}>
                {PAYMENT_METHODS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    role="radio"
                    aria-checked={method === item.value}
                    className={method === item.value ? "is-on" : ""}
                    onClick={() => setMethod(item.value)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </FieldBlock>
            <FieldBlock label={t("aBill.comment")}>
              <textarea rows={2} value={note} maxLength={500} placeholder={t("aBill.payNote")} onChange={(e) => setNote(e.target.value)} />
            </FieldBlock>
          </>
        ) : null}
      </form>
    </Sheet>
  );
}

/** Issue a new invoice (a charge) to a student. */
export function InvoiceSheet({ students, initialStudent = "", onClose, onSaved }) {
  const [studentId, setStudentId] = useState(initialStudent);
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(today());
  const [description, setDescription] = useState(t("aBill.membership"));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    const value = priceToApi(amount);
    if (!studentId) return setError(t("aBill.chooseAStudent"));
    if (!value || Number(value) <= 0) return setError(t("aBill.enterAnAmountAbove"));
    setSaving(true);
    try {
      const created = await api.post("/invoices", {
        student: studentId,
        amount: value,
        due_at: new Date(`${dueDate}T18:00`).toISOString(),
        description: description.trim(),
      });
      onSaved(t("aBill.invoiceIssued"), created, studentId);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <Sheet
      title={t("aBill.newInvoice")}
      subtitle={t("aBill.newChargeForA")}
      onClose={onClose}
      busy={saving}
      foot={
        <>
          <span className="bl-foot-sum" />
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {t("aBill.cancel")}
          </Button>
          <Button type="submit" form="bl-invoice-form" busy={saving}>
            {t("aBill.issueInvoice2")}
          </Button>
        </>
      }
    >
      <form id="bl-invoice-form" className="sheet-body bl-form" onSubmit={submit}>
        {error ? <p className="bl-error" role="alert">{error}</p> : null}
        <FieldBlock label={t("aBill.student")}>
          <StudentPicker students={students} value={studentId} onChange={setStudentId} autoFocus={!initialStudent} />
        </FieldBlock>
        <div className="bl-form-row">
          <FieldBlock label={t("aBill.amount")}>
            <MoneyInput required value={amount} onChange={setAmount} />
          </FieldBlock>
          <FieldBlock label={t("aBill.dueDate")}>
            <input type="date" required value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </FieldBlock>
        </div>
        <FieldBlock label={t("aBill.description")}>
          <input value={description} maxLength={200} placeholder={t("aBill.membershipLessonPack")} onChange={(e) => setDescription(e.target.value)} />
        </FieldBlock>
      </form>
    </Sheet>
  );
}

/** Everything about one student's money: totals, invoices and payments. */
export function StudentBillingSheet({ row, onClose, onTakePayment, onNewInvoice }) {
  const place = [row.groupName, row.courseName].filter(Boolean).join(" · ");
  return (
    <Sheet
      wide
      title={row.student.full_name}
      subtitle={[formatUzPhone(row.student.phone), place].filter(Boolean).join(" · ")}
      onClose={onClose}
      foot={
        <>
          <span className="bl-foot-sum" />
          <Button variant="secondary" onClick={() => onNewInvoice(row.id)}>
            {t("aBill.newInvoice")}
          </Button>
          <Button onClick={() => onTakePayment(row.id)} disabled={!row.openInvoices.length}>
            {t("aBill.takePayment")}
          </Button>
        </>
      }
    >
      <div className="sheet-body bl-card">
        <div className="bl-card-head">
          <Avatar name={row.student.full_name} />
          <StatusPill status={row.status} />
          {row.overdueDays ? <span className="bl-overdue">{t("aBill.overdueFor", { days: row.overdueDays })}</span> : null}
        </div>

        <div className="bl-sum-tiles">
          <div>
            <span>{t("aBill.charged")}</span>
            <strong>{money(row.charged, row.currency)}</strong>
          </div>
          <div>
            <span>{t("aBill.stPaid")}</span>
            <strong className="is-teal">{money(row.paid, row.currency)}</strong>
          </div>
          <div>
            <span>{t("aBill.stDebt")}</span>
            <strong className={row.debt > 0 ? "is-red" : ""}>{money(row.debt, row.currency)}</strong>
            {row.nextDue ? <small>{t("aBill.dueBy", { date: formatDate(row.nextDue) })}</small> : null}
          </div>
        </div>

        <section className="bl-card-section">
          <h3>
            <IconReceipt size={18} /> {t("aBill.invoices")}
          </h3>
          <ul className="bl-lines">
            {row.invoices.map((invoice) => {
              const left = invoiceBalance(invoice);
              return (
                <li key={invoice.id}>
                  <span className="bl-line-main">
                    <strong>{invoice.description || invoice.number}</strong>
                    <small>
                      {invoice.number} · {t("aBill.dueBy", { date: formatDate(invoice.due_at) })}
                    </small>
                  </span>
                  <span className="bl-line-sum">
                    <strong>{money(invoice.amount, invoice.currency)}</strong>
                    {left > 0 ? (
                      <small className="is-red">
                        {t("aBill.balance")}: {money(left, invoice.currency)}
                      </small>
                    ) : null}
                  </span>
                  <StatusPill status={invoiceState(invoice)} />
                  {left > 0 ? (
                    <Button variant="secondary" className="is-sm" onClick={() => onTakePayment(row.id, String(invoice.id))}>
                      {t("aBill.take")}
                    </Button>
                  ) : (
                    <span className="bl-line-gap" />
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="bl-card-section">
          <h3>
            <IconCard size={18} /> {t("aBill.paymentHistory")}
          </h3>
          {row.history.length ? (
            <ul className="bl-lines">
              {row.history.map(({ payment, invoice }) => (
                <li key={payment.id}>
                  <span className="bl-line-main">
                    <strong>{formatWhen(payment.paid_at)}</strong>
                    <small>
                      {methodLabel(payment.method)} · {invoice.number}
                      {payment.note ? ` · ${payment.note}` : ""}
                    </small>
                  </span>
                  <span className="bl-line-sum">
                    <strong className="is-teal">+{money(payment.amount, invoice.currency)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t("aBill.noPaymentsYet")}</p>
          )}
        </section>
      </div>
    </Sheet>
  );
}
