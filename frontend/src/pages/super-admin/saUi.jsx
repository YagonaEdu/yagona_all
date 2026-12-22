/** Presentation helpers shared by the platform cabinet (styles in styles/super-admin.css). */
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";

export function Skeleton() {
  return <span className="sa-skeleton" aria-hidden="true" />;
}

/** Shows a skeleton instead of a value while the first load is in flight. */
export function pending(loading, value) {
  return loading ? <Skeleton /> : value;
}

export function LoadingState({ label = "Загрузка данных…" }) {
  return (
    <div className="empty sa-loading" role="status" aria-live="polite">
      {label}
    </div>
  );
}

/** Key figures in one strip: [{ label, value, hint, tone }]. */
export function Figures({ items, loading }) {
  return (
    <dl className="sa-figures">
      {items.map((item) => (
        <div key={item.label} className={item.tone ? `is-${item.tone}` : undefined}>
          <dt>{item.label}</dt>
          <dd>
            <strong>{pending(loading, item.value)}</strong>
            {item.hint && !loading ? <span>{item.hint}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A row of mutually exclusive filters: [{ value, label, count }]. */
export function Tabs({ items, value, onChange, label }) {
  return (
    <div className="sa-tabs" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          className={value === item.value ? "is-on" : undefined}
          aria-pressed={value === item.value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
          {item.count == null ? null : <span>{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

function ConfirmDialog({ title, body, action, danger, onAnswer }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    const before = document.activeElement;
    cancelRef.current?.querySelector("button")?.focus();
    // Capture: the dialog underneath must not take the same Escape.
    function onKey(event) {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onAnswer(false);
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      before?.focus?.();
    };
  }, [onAnswer]);

  return (
    <div className="overlay sa-confirm" role="alertdialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        className="overlay-backdrop"
        aria-label="Отмена"
        tabIndex={-1}
        onClick={() => onAnswer(false)}
      />
      <div className="sheet">
        <h2>{title}</h2>
        {body ? <p>{body}</p> : null}
        <div className="sa-confirm-actions" ref={cancelRef}>
          <Button className="secondary" onClick={() => onAnswer(false)}>
            Отмена
          </Button>
          <Button className={danger ? "danger" : ""} onClick={() => onAnswer(true)}>
            {action}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * const [confirmNode, confirm] = useConfirm();
 * if (!(await confirm({ title, body, action, danger }))) return;
 */
export function useConfirm() {
  const [question, setQuestion] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback(
    (next) =>
      new Promise((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setQuestion(next);
      }),
    [],
  );
  const answer = useCallback((value) => {
    resolver.current?.(value);
    resolver.current = null;
    setQuestion(null);
  }, []);
  return [question ? <ConfirmDialog {...question} onAnswer={answer} /> : null, confirm];
}
