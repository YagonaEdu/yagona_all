import { useCallback, useEffect, useState } from "react";
import { Banner, DataTable, PageHeader, StatCard, TextAction } from "@/components/ui";
import { getPlatformAIUsage, updatePlatformAIAccess } from "@/services/tenant";
import { LoadingState, pending } from "./saUi";

const PERIODS = [7, 30, 90];

const FEATURES = {
  tutor: "Репетитор",
  notebook_check: "Проверка тетрадей",
  homework_generator: "Генератор ДЗ",
  parent_report: "Отчёт родителям",
  churn_risk: "Риск оттока",
  owner_digest: "Сводка владельцу",
  student_digest: "Сводка ученику",
  vocab_sentence: "Словарь",
  selftest_material: "Самотест: материал",
  selftest_sentence: "Самотест: предложение",
  selftest_short: "Самотест: ответ",
};

const featureLabel = (code) => FEATURES[code] || code;
const num = (value) => Number(value || 0).toLocaleString("ru-RU");

function LimitCell({ used, limit }) {
  if (limit == null) return <span className="muted">{num(used)} · без лимита</span>;
  const share = limit ? Math.min(1, used / limit) : 1;
  return (
    <div className="ai-limit">
      <span>
        {num(used)} / {num(limit)}
      </span>
      <span className={`ai-meter${share >= 1 ? " is-full" : share >= 0.8 ? " is-high" : ""}`}>
        <span style={{ width: `${share * 100}%` }} />
      </span>
    </div>
  );
}

function LimitForm({ row, busy, onSave, onCancel }) {
  const [tokens, setTokens] = useState(row.ai_monthly_token_limit ?? "");
  const [requests, setRequests] = useState(row.ai_monthly_request_limit ?? "");
  const toValue = (value) => (String(value).trim() === "" ? null : Number(value));

  return (
    <form
      className="ai-limit-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          ai_monthly_token_limit: toValue(tokens),
          ai_monthly_request_limit: toValue(requests),
        });
      }}
    >
      <label>
        <span>Токенов в месяц</span>
        <input
          type="number"
          min="0"
          inputMode="numeric"
          placeholder="без лимита"
          value={tokens}
          onChange={(event) => setTokens(event.target.value)}
        />
      </label>
      <label>
        <span>Запросов в месяц</span>
        <input
          type="number"
          min="0"
          inputMode="numeric"
          placeholder="без лимита"
          value={requests}
          onChange={(event) => setRequests(event.target.value)}
        />
      </label>
      <div className="table-actions">
        <button type="submit" className="btn compact" disabled={busy}>
          Сохранить
        </button>
        <button type="button" className="btn secondary compact" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  );
}

function DailyBars({ days }) {
  if (!days.length) return <p className="muted">За период запросов не было.</p>;
  const max = Math.max(1, ...days.map((day) => day.tokens));
  return (
    <div className="ai-bars" role="img" aria-label="Токены по дням">
      {days.map((day) => (
        <span
          key={day.day}
          title={`${day.day}: ${num(day.tokens)} токенов, ${num(day.requests)} запросов`}
          style={{ height: `${Math.max(2, (day.tokens / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

function topFeatures(row) {
  if (!row.by_feature.length) return "—";
  return [...row.by_feature]
    .sort((a, b) => b.tokens - a.tokens || b.requests - a.requests)
    .slice(0, 2)
    .map((item) => featureLabel(item.feature))
    .join(", ");
}

export default function AIUsagePage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busyId, setBusyId] = useState("");
  const [editingId, setEditingId] = useState("");

  const load = useCallback(async (period) => {
    setError("");
    try {
      setData(await getPlatformAIUsage(period));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(days);
  }, [days, load]);

  async function save(row, payload, message) {
    setError("");
    setInfo("");
    setBusyId(row.id);
    try {
      await updatePlatformAIAccess(row.id, payload);
      setInfo(`«${row.name}»: ${message}`);
      setEditingId("");
      await load(days);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId("");
    }
  }

  const centers = data?.centers || [];
  const totals = data?.totals;
  const enabled = centers.filter((row) => row.ai_enabled).length;

  return (
    <div>
      <PageHeader
        eyebrow="Аналитика"
        title="AI"
        subtitle="Доступ центров к AI, месячные лимиты и расход токенов."
        actions={
          <div className="plan-inline" role="group" aria-label="Период">
            {PERIODS.map((value) => (
              <button
                key={value}
                type="button"
                className={`plan-mini${days === value ? " is-on" : ""}`}
                aria-pressed={days === value}
                onClick={() => setDays(value)}
              >
                {value} дней
              </button>
            ))}
          </div>
        }
      />
      <Banner>{error}</Banner>
      <Banner tone="ok">{info}</Banner>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <StatCard
          label="Токены"
          value={pending(loading, num(totals?.tokens))}
          hint={
            loading || !totals
              ? null
              : `вход ${num(totals.input_tokens)} · выход ${num(totals.output_tokens)}`
          }
        />
        <StatCard label="Запросы" value={pending(loading, num(totals?.requests))} />
        <StatCard label="Ошибки" value={pending(loading, num(totals?.failed))} />
        <StatCard label="AI включён" value={pending(loading, `${enabled} из ${centers.length}`)} />
      </div>

      <div className="grid cols-2" style={{ gap: 16, alignItems: "start", marginBottom: 16 }}>
        <section className="card">
          <div className="section-head">
            <h3>Токены по дням</h3>
          </div>
          {loading ? <LoadingState /> : <DailyBars days={data?.by_day || []} />}
        </section>
        <section className="card">
          <div className="section-head">
            <h3>По функциям</h3>
          </div>
          {loading ? (
            <LoadingState />
          ) : (
            <DataTable
              rows={(data?.by_feature || []).map((row) => ({ ...row, id: row.feature }))}
              empty="Нет данных"
              columns={[
                { key: "feature", title: "Функция", render: (row) => featureLabel(row.feature) },
                { key: "requests", title: "Запросы", render: (row) => num(row.requests) },
                { key: "tokens", title: "Токены", render: (row) => num(row.tokens) },
              ]}
            />
          )}
        </section>
      </div>

      <div className="card">
        <div className="section-head">
          <h3>Центры</h3>
          {data ? <span className="muted">Месяц считается с {data.month_start}</span> : null}
        </div>
        {loading ? (
          <LoadingState />
        ) : (
          <DataTable
            rows={centers}
            empty="Нет центров"
            columns={[
              {
                key: "name",
                title: "Центр",
                render: (row) => (
                  <div className="center-cell">
                    <strong>{row.name}</strong>
                    <span>{topFeatures(row)}</span>
                  </div>
                ),
              },
              {
                key: "ai_enabled",
                title: "Доступ",
                render: (row) => (
                  <button
                    type="button"
                    className={`product-chip is-btn${row.ai_enabled ? " is-on" : ""}`}
                    aria-pressed={row.ai_enabled}
                    disabled={busyId === row.id}
                    onClick={() =>
                      save(
                        row,
                        { ai_enabled: !row.ai_enabled },
                        row.ai_enabled ? "AI выключен" : "AI включён",
                      )
                    }
                  >
                    {row.ai_enabled ? "Включён" : "Выключен"}
                  </button>
                ),
              },
              {
                key: "month_tokens",
                title: "Токены за месяц",
                render: (row) =>
                  editingId === row.id ? (
                    <LimitForm
                      row={row}
                      busy={busyId === row.id}
                      onCancel={() => setEditingId("")}
                      onSave={(payload) => save(row, payload, "лимиты сохранены")}
                    />
                  ) : (
                    <LimitCell used={row.month.tokens} limit={row.ai_monthly_token_limit} />
                  ),
              },
              {
                key: "month_requests",
                title: "Запросы за месяц",
                render: (row) => (
                  <LimitCell used={row.month.requests} limit={row.ai_monthly_request_limit} />
                ),
              },
              {
                key: "period",
                title: `За ${days} дней`,
                render: (row) => (
                  <span>
                    {num(row.period.tokens)} ток. · {num(row.period.requests)} запр.
                  </span>
                ),
              },
              {
                key: "actions",
                title: "",
                render: (row) =>
                  editingId === row.id ? null : (
                    <TextAction onClick={() => setEditingId(row.id)}>Лимиты</TextAction>
                  ),
              },
            ]}
          />
        )}
      </div>
    </div>
  );
}
