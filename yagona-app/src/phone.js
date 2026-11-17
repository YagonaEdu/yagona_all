const COUNTRY = "998";
const LOCAL_LEN = 9;

export function isPhoneIdentifier(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  if (text.startsWith("+")) return true;
  if (/^[0-9]/.test(text)) return true;
  return false;
}

export function looksLikeEmail(value) {
  return /[A-Za-z@]/.test(value) && !String(value).trim().startsWith("+");
}

export function formatUzPhone(raw) {
  const digits = String(raw).replace(/\D/g, "");
  // Typing the country code by hand: «+9», «+99» stay as typed, so «+998…»
  // never turns into «+998 99 8…».
  if (digits.length < COUNTRY.length && COUNTRY.startsWith(digits)) {
    return "+" + digits;
  }
  let rest = digits;

  if (rest.startsWith(COUNTRY)) {
    rest = rest.slice(COUNTRY.length);
  }

  rest = rest.slice(0, LOCAL_LEN);

  const parts = ["+" + COUNTRY];
  if (rest.length > 0) parts.push(rest.slice(0, 2));
  if (rest.length > 2) parts.push(rest.slice(2, 5));
  if (rest.length > 5) parts.push(rest.slice(5, 7));
  if (rest.length > 7) parts.push(rest.slice(7, 9));

  if (rest.length === 0) return "+" + COUNTRY + " ";
  return parts.join(" ");
}

export function toPhoneDigits(value) {
  return String(value).replace(/\s/g, "");
}

export function applyIdentifierInput(previous, next) {
  if (next === "") return "";
  if (looksLikeEmail(next)) return next;

  const deleting = next.length < String(previous).length;
  const digits = next.replace(/\D/g, "");

  if (deleting && digits.length <= COUNTRY.length) {
    // Erasing the country code: let it go digit by digit, then clear.
    return digits.length ? "+" + digits : "";
  }

  if (next === "+") return "+";

  if (isPhoneIdentifier(next) || isPhoneIdentifier(previous)) {
    const formatted = formatUzPhone(next);
    // Backspace over a space: drop the digit before it instead of putting the
    // same text back (which made the field impossible to erase).
    if (deleting && formatted === previous) return formatUzPhone(digits.slice(0, -1));
    return formatted;
  }

  return next;
}
