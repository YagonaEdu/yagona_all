const ALLOWED = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * Returns the url only for http/https/mailto/tel or a same-origin path ("/media/x");
 * anything else (javascript:, data:, protocol-relative //host, ...) gives undefined.
 */
export function safeHref(url) {
  if (typeof url !== "string") return undefined;
  const value = url.trim();
  if (!value) return undefined;
  if (value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\")) return value;
  try {
    return ALLOWED.has(new URL(value).protocol) ? value : undefined;
  } catch {
    return undefined;
  }
}
