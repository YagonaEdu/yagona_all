/* Small parts of the payments page: status pill, income chart, student picker. */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui";
import { t } from "@/i18n";
import { formatUzPhone, money } from "@/utils/format";
import { IconClose, IconSearch } from "@/pages/education-admin/resepshen_yagona/rxIcons";
import { STATUS_LABELS, shortMoney } from "./billingModel";

export function StatusPill({ status }) {
  return <span className={`bl-pill is-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

/* Bars per day (or month) over three quiet grid lines; hovering a bar shows its exact sum. */
export function IncomeChart({ points, currency }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...points.map((item) => item.amount));
  const total = points.reduce((sum, item) => sum + item.amount, 0);
  const every = Math.max(1, Math.ceil(points.length / 10));

  return (
    <div className="bl-chart">
      <div className="bl-chart-total" aria-live="polite">
        <span>{active ? active.title : t("aBill.totalForPeriod")}</span>
        <strong>{money(active ? active.amount : total, currency)}</strong>
      </div>
      {total ? (
        <div className="bl-chart-plot" onMouseLeave={() => setActive(null)}>
          <div className="bl-chart-grid" aria-hidden="true">
            {[1, 0.5, 0].map((f) => (
              <span key={f}>
                <em>{f ? shortMoney(max * f) : "0"}</em>
              </span>
            ))}
          </div>
          <ol className="bl-chart-bars" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
            {points.map((item, index) => (
              <li
                key={item.key}
                className={`${item.amount ? "has-value" : ""}${active?.key === item.key ? " is-active" : ""}`}
                onMouseEnter={() => setActive(item)}
                title={`${item.title}: ${money(item.amount, currency)}`}
              >
                <span className="bl-chart-bar">
                  <i style={{ height: `${item.amount ? Math.max(4, (item.amount / max) * 100) : 0}%` }} />
                </span>
                {/* Every other label hides on phones, where three days' bars are narrower than a date. */}
                <small className={index % (every * 2) === every ? "is-minor" : undefined}>
                  {index % every === 0 ? item.label : ""}
                </small>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="bl-chart-empty">{t("aBill.chartEmpty")}</p>
      )}
    </div>
  );
}

/* Search-as-you-type picker over the centre's students (name or any part of the phone). */
export function StudentPicker({ students, value, onChange, disabled, autoFocus }) {
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const selected = students.find((item) => String(item.id) === String(value)) || null;

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return students
      .filter((item) => {
        if (!q) return true;
        const phone = String(item.phone || "").replace(/\D/g, "");
        return item.full_name.toLowerCase().includes(q) || (digits && phone.includes(digits));
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"))
      .slice(0, 50);
  }, [students, query]);

  useEffect(() => {
    function onDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  useEffect(() => setCursor(0), [query, open]);

  function pick(item) {
    onChange(String(item.id));
    setOpen(false);
    setQuery("");
  }

  if (selected) {
    return (
      <div className={`bl-picked${disabled ? " is-disabled" : ""}`}>
        <Avatar name={selected.full_name} />
        <span>
          <strong>{selected.full_name}</strong>
          <small>{formatUzPhone(selected.phone) || "—"}</small>
        </span>
        {!disabled ? (
          <button
            type="button"
            className="bl-icon-btn"
            aria-label={t("aBill.clear")}
            onClick={() => {
              onChange("");
              setOpen(true);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
          >
            <IconClose size={16} />
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="bl-picker" ref={rootRef}>
      <label className="bl-search">
        <IconSearch size={18} />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          placeholder={t("aBill.startTypingAName")}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setCursor((i) => Math.min(i + 1, matches.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setCursor((i) => Math.max(i - 1, 0));
            } else if (event.key === "Enter" && open && matches[cursor]) {
              event.preventDefault();
              pick(matches[cursor]);
            } else if (event.key === "Escape" && open) {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </label>
      {open ? (
        <ul className="bl-picker-list" id={listId} role="listbox">
          {matches.length ? (
            matches.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === cursor}
                  className={index === cursor ? "is-cursor" : ""}
                  onMouseEnter={() => setCursor(index)}
                  onClick={() => pick(item)}
                >
                  <Avatar name={item.full_name} />
                  <span>
                    <strong>{item.full_name}</strong>
                    <small>{formatUzPhone(item.phone) || "—"}</small>
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="bl-picker-empty">{t("aBill.nothingFound")}</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
