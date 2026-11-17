/*
 * Student cabinet texts. Its screens were written in Russian, so the Russian text itself is the key:
 * tr("Мои курсы") → "Kurslarim" / "My courses"; tr("Сдано {p0} из {p1}", { p0, p1 }) fills the
 * placeholders. Translations live in ./messages/studentText.js; a text without one stays Russian.
 * Labels kept in module-level constants are read once, so the student cabinet reloads on a
 * language switch (see StudentLayout).
 */
import { activeLanguage } from "./index";
import { STUDENT_TEXT } from "./messages/studentText";

export function tr(ru, params) {
  const lang = activeLanguage();
  const text = lang === "ru" ? ru : STUDENT_TEXT[ru]?.[lang] ?? ru;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) =>
    params[name] === undefined || params[name] === null ? match : String(params[name]),
  );
}
