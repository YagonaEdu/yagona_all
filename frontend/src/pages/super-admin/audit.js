/** Words for the platform journal (backend audit.models.PlatformLog). */
import { LICENSE_LABELS } from "@/constants";
import { formatDate, money } from "@/utils/format";

const ACTIONS = {
  "auth.login": "Вход в кабинет",
  "auth.login_failed": "Неудачная попытка входа",
  "auth.password": "Смена пароля",
  "auth.2fa_on": "Включён вход с кодом",
  "auth.2fa_off": "Отключён вход с кодом",
  "auth.2fa_codes": "Новые резервные коды",
  "auth.logout_others": "Завершены другие сеансы",
  "center.create": "Подключён центр",
  "center.update": "Изменён центр",
  "center.open": "Открыт кабинет центра",
  "center.change": "Изменения внутри кабинета центра",
  "plan.create": "Создан тариф",
  "plan.update": "Изменён тариф",
  "plan.disable": "Отключён тариф",
  "ai.access": "Изменён доступ к AI",
};

const WARNING = new Set(["auth.login_failed", "auth.2fa_off"]);

const FIELDS = {
  name: "название",
  slug: "адрес",
  plan: "тариф",
  billing_cycle: "цикл оплаты",
  monthly_price: "цена в месяц",
  licensed_from: "начало лицензии",
  licensed_until: "оплачено до",
  includes_crm: "CRM",
  includes_app: "приложение",
  is_active: "доступ",
  license_status: "статус",
  legal_name: "юр. название",
  legal_address: "юр. адрес",
  city: "город",
  contact_phone: "телефон",
  stir: "ИНН",
  director_name: "директор",
  contract_number: "номер договора",
  contract_signed_on: "дата договора",
  notes: "комментарий",
  documents: "документы",
  owner_email: "email владельца",
  owner_phone: "телефон владельца",
  owner_first_name: "имя владельца",
  owner_last_name: "фамилия владельца",
  owner_password: "пароль владельца",
  default_monthly_price: "цена",
  default_billing_cycle: "цикл оплаты",
  duration_days: "срок, дней",
  is_trial: "пробный",
  description: "описание",
  sort_order: "порядок",
  ai_enabled: "AI",
  ai_monthly_token_limit: "лимит токенов",
  ai_monthly_request_limit: "лимит запросов",
  sessions: "сеансов",
  second_step: "второй шаг",
  place: "где",
};

const WORDS = {
  changed: "изменён",
  deleted: "удалены",
  uploaded: "загружены",
  app: "код из приложения",
  totp: "код из приложения",
  recovery: "резервный код",
};

function plain(key, value) {
  if (value === true) return "вкл.";
  if (value === false) return "выкл.";
  if (value == null || value === "") return "пусто";
  if (/price/.test(key)) return money(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return formatDate(value);
  return LICENSE_LABELS[value] || WORDS[value] || String(value);
}

export function actionLabel(action) {
  return ACTIONS[action] || action;
}

export function isWarning(action) {
  return WARNING.has(action);
}

/** «тариф: Старт → Бизнес; доступ: вкл. → выкл.» */
export function changesText(changes) {
  return Object.entries(changes || {})
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => {
      const label = FIELDS[key] || key;
      if (Array.isArray(value) && value.length === 2) {
        return `${label}: ${plain(key, value[0])} → ${plain(key, value[1])}`;
      }
      if (value && typeof value === "object") return label;
      return `${label}: ${plain(key, value)}`;
    })
    .join("; ");
}

/** «Chrome, Windows» out of a User-Agent string. */
export function deviceLabel(agent = "") {
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /OPR\//.test(agent)
      ? "Opera"
      : /YaBrowser/.test(agent)
        ? "Яндекс Браузер"
        : /Chrome\//.test(agent)
          ? "Chrome"
          : /Firefox\//.test(agent)
            ? "Firefox"
            : /Safari\//.test(agent)
              ? "Safari"
              : "";
  const system = /Android/.test(agent)
    ? "Android"
    : /iPhone|iPad/.test(agent)
      ? "iOS"
      : /Windows/.test(agent)
        ? "Windows"
        : /Mac OS/.test(agent)
          ? "macOS"
          : /Linux/.test(agent)
            ? "Linux"
            : "";
  return [browser, system].filter(Boolean).join(", ") || "Неизвестное устройство";
}
