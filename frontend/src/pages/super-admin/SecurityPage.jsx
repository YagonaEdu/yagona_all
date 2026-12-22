import { useCallback, useEffect, useMemo, useState } from "react";
import { encode } from "uqr";
import { Banner, Button, DataTable, Field, PageHeader } from "@/components/ui";
import {
  changePassword,
  confirmTwoFactor,
  disableTwoFactor,
  getTwoFactor,
  renewRecoveryCodes,
  setupTwoFactor,
  signOutOthers,
} from "@/services/auth/security";
import { listPlatformAudit } from "@/services/tenant";
import { formatDate, formatWhen } from "@/utils/format";
import { actionLabel, changesText, deviceLabel, isWarning } from "./audit";
import { LoadingState, Tabs, useConfirm } from "./saUi";

const GROUPS = [
  { value: "", label: "Все" },
  { value: "auth", label: "Входы" },
  { value: "center", label: "Центры" },
  { value: "plan", label: "Тарифы" },
  { value: "ai", label: "AI" },
];

/* Drawn here: the secret inside the code never leaves the page. */
function QrCode({ text }) {
  const { size, path } = useMemo(() => {
    const code = encode(text, { ecc: "M", border: 2 });
    let d = "";
    code.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x} ${y}h1v1h-1z`;
      }),
    );
    return { size: code.size, path: d };
  }, [text]);
  return (
    <svg
      className="sa-qr"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="QR-код для приложения-аутентификатора"
    >
      <path d={path} />
    </svg>
  );
}

function CodeField({ value, onChange, label = "Код из приложения", ...rest }) {
  return (
    <Field label={label}>
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="one-time-code"
        maxLength={16}
        spellCheck="false"
        {...rest}
      />
    </Field>
  );
}

function PasswordField({ value, onChange, label = "Ваш пароль", autoComplete = "current-password" }) {
  return (
    <Field label={label}>
      <input
        type="password"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
      />
    </Field>
  );
}

function RecoveryCodes({ codes, onDone }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="sa-codes">
      <h4>Резервные коды</h4>
      <p>
        Каждый код открывает кабинет один раз, если телефона нет под рукой. Сохраните их в надёжном
        месте: больше они не появятся.
      </p>
      <ul>
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="row">
        <Button className="secondary" onClick={copy}>
          {copied ? "Скопировано" : "Скопировать"}
        </Button>
        <Button onClick={onDone}>Я сохранил коды</Button>
      </div>
    </div>
  );
}

function TwoFactorCard({ onChanged }) {
  const [device, setDevice] = useState(null);
  // "" | setup | scan | codes | renew | disable
  const [mode, setMode] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    getTwoFactor().then(setDevice, (err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  function go(next) {
    setMode(next);
    setPassword("");
    setCode("");
    setError("");
    if (!next) {
      setSetup(null);
      setCodes([]);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "setup") {
        setSetup(await setupTwoFactor(password));
        go("scan");
      } else if (mode === "disable") {
        await disableTwoFactor(password, code.trim());
        go("");
      } else {
        const answer =
          mode === "scan"
            ? await confirmTwoFactor(code.trim())
            : await renewRecoveryCodes(password, code.trim());
        setCodes(answer.recovery_codes);
        go("codes");
      }
      load();
      onChanged();
    } catch (err) {
      setError(err.message);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  const enabled = Boolean(device?.enabled);
  return (
    <section className="card sa-security">
      <div className="section-head">
        <h3>Вход с кодом</h3>
        {device ? (
          <span className={`status ${enabled ? "active" : "trial"}`}>
            {enabled ? "Включён" : "Выключен"}
          </span>
        ) : null}
      </div>
      <Banner>{error}</Banner>

      {mode === "" ? (
        <>
          <p className="sa-text">
            {enabled
              ? `После пароля кабинет спрашивает код из приложения. Включено ${formatDate(device.enabled_at)}, резервных кодов осталось: ${device.recovery_left}.`
              : "После пароля кабинет спросит 6 цифр из приложения на телефоне. Украденный пароль без телефона не поможет войти."}
          </p>
          {device ? (
            <div className="row">
              {enabled ? (
                <>
                  <Button className="secondary" onClick={() => go("renew")}>
                    Новые резервные коды
                  </Button>
                  <Button className="secondary" onClick={() => go("disable")}>
                    Отключить
                  </Button>
                </>
              ) : (
                <Button onClick={() => go("setup")}>Включить</Button>
              )}
            </div>
          ) : null}
        </>
      ) : mode === "codes" ? (
        <RecoveryCodes codes={codes} onDone={() => go("")} />
      ) : (
        <form onSubmit={submit} className="sa-form" noValidate>
          {mode === "scan" ? (
            <div className="sa-scan">
              <QrCode text={setup.uri} />
              <div>
                <p className="sa-text">
                  Откройте Google Authenticator, Microsoft Authenticator или другое такое приложение
                  и отсканируйте QR-код. Затем введите 6 цифр, которые оно покажет.
                </p>
                <p className="sa-text">
                  Не сканируется? Введите ключ вручную:
                  <code>{setup.secret.match(/.{1,4}/g).join(" ")}</code>
                </p>
              </div>
            </div>
          ) : (
            <PasswordField value={password} onChange={setPassword} />
          )}
          {mode === "setup" ? null : (
            <CodeField
              value={code}
              onChange={setCode}
              label={mode === "scan" ? "Код из приложения" : "Код из приложения или резервный"}
            />
          )}
          <div className="row">
            <Button
              type="submit"
              className={mode === "disable" ? "danger" : ""}
              busy={busy}
              disabled={(mode !== "scan" && !password) || (mode !== "setup" && code.trim().length < 6)}
            >
              {{ setup: "Продолжить", scan: "Включить", renew: "Создать коды", disable: "Отключить" }[mode]}
            </Button>
            <Button className="secondary" onClick={() => go("")}>
              Отмена
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function PasswordCard({ onChanged }) {
  const empty = { current: "", next: "", repeat: "" };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));

  async function submit(event) {
    event.preventDefault();
    setInfo("");
    if (form.next.length < 8) return setError("Новый пароль должен быть не короче 8 символов.");
    if (form.next !== form.repeat) return setError("Пароли не совпадают.");
    setError("");
    setBusy(true);
    try {
      await changePassword(form.current, form.next);
      setForm(empty);
      setInfo("Пароль изменён. На других устройствах нужно войти заново.");
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card sa-security">
      <div className="section-head">
        <h3>Пароль</h3>
      </div>
      <Banner>{error}</Banner>
      <Banner tone="ok">{info}</Banner>
      <form onSubmit={submit} className="sa-form" noValidate>
        <PasswordField label="Текущий пароль" value={form.current} onChange={set("current")} />
        <PasswordField
          label="Новый пароль"
          value={form.next}
          onChange={set("next")}
          autoComplete="new-password"
        />
        <PasswordField
          label="Новый пароль ещё раз"
          value={form.repeat}
          onChange={set("repeat")}
          autoComplete="new-password"
        />
        <div className="row">
          <Button
            type="submit"
            className="secondary"
            busy={busy}
            disabled={!form.current || !form.next || !form.repeat}
          >
            Сменить пароль
          </Button>
        </div>
      </form>
    </section>
  );
}

function SessionsCard({ confirm, onChanged }) {
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    const yes = await confirm({
      title: "Завершить другие сеансы?",
      body: "На всех остальных устройствах и в других браузерах нужно будет войти заново. Здесь вы останетесь в кабинете.",
      action: "Завершить",
    });
    if (!yes) return;
    setError("");
    setInfo("");
    setBusy(true);
    try {
      const { revoked } = await signOutOthers();
      setInfo(
        revoked
          ? `Завершено сеансов: ${revoked}. Открытые вкладки закроются в течение 15 минут.`
          : "Других сеансов нет.",
      );
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card sa-security">
      <div className="section-head">
        <h3>Сеансы</h3>
      </div>
      <Banner>{error}</Banner>
      <Banner tone="ok">{info}</Banner>
      <p className="sa-text">
        Входили с чужого компьютера или потеряли телефон? Завершите все сеансы, кроме этого. Без
        действий кабинет сам закрывается через 30 минут.
      </p>
      <div className="row">
        <Button className="secondary" busy={busy} onClick={run}>
          Завершить другие сеансы
        </Button>
      </div>
    </section>
  );
}

function Journal() {
  const [group, setGroup] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let stale = false;
    listPlatformAudit({ group, search, page, page_size: 25 }).then(
      (answer) => {
        if (stale) return;
        setError("");
        setData((prev) =>
          page > 1 && prev ? { ...answer, results: [...prev.results, ...answer.results] } : answer,
        );
      },
      (err) => !stale && setError(err.message),
    );
    return () => {
      stale = true;
    };
  }, [group, search, page]);

  return (
    <section className="card">
      <div className="section-head">
        <h3>Журнал действий</h3>
        <input
          className="sa-search"
          type="search"
          aria-label="Поиск по журналу"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder="Центр, сотрудник или IP"
        />
      </div>
      <Tabs
        label="Раздел журнала"
        items={GROUPS}
        value={group}
        onChange={(value) => {
          setGroup(value);
          setPage(1);
        }}
      />
      <Banner>{error}</Banner>
      {data ? (
        <DataTable
          rows={data.results}
          empty="Записей нет"
          columns={[
            {
              key: "action",
              title: "Действие",
              render: (row) => (
                <div className="center-cell">
                  <strong className={isWarning(row.action) ? "is-danger" : undefined}>
                    {actionLabel(row.action)}
                  </strong>
                  <span>
                    {[row.target, changesText(row.changes)].filter(Boolean).join(" · ")}
                  </span>
                </div>
              ),
            },
            { key: "actor_name", title: "Кто" },
            {
              key: "ip_address",
              title: "Откуда",
              render: (row) => (
                <div className="center-cell is-plain">
                  <strong>{row.ip_address || "—"}</strong>
                  <span title={row.user_agent}>{deviceLabel(row.user_agent)}</span>
                </div>
              ),
            },
            {
              key: "created_at",
              title: "Когда",
              align: "right",
              render: (row) => formatWhen(row.created_at),
            },
          ]}
        />
      ) : error ? null : (
        <LoadingState />
      )}
      {data?.next ? (
        <button type="button" className="sa-more" onClick={() => setPage((value) => value + 1)}>
          Показать ещё ({data.count - data.results.length})
        </button>
      ) : null}
    </section>
  );
}

export default function SecurityPage() {
  const [confirmNode, confirm] = useConfirm();
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((value) => value + 1), []);

  return (
    <div>
      <PageHeader
        title="Безопасность"
        subtitle="Защита вашего входа и журнал того, что делали главные администраторы."
      />
      <div className="sa-split">
        <div className="sa-stack">
          <TwoFactorCard onChanged={changed} />
          <SessionsCard confirm={confirm} onChanged={changed} />
        </div>
        <PasswordCard onChanged={changed} />
      </div>
      <Journal key={version} />
      {confirmNode}
    </div>
  );
}
