/*
 * Maths text renderer: Markdown subset + LaTeX ($...$ inline, $$...$$ display) via KaTeX.
 * Every non-math character is HTML-escaped before markup is added, so library texts
 * can never inject HTML. Supported Markdown: paragraphs, line breaks, **bold**, `code`,
 * "- " bullet lists and "1. " numbered lists. No markdown library on purpose.
 */
import { useMemo } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

const MARK = "\u0000";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderTex(source, displayMode) {
  try {
    // Inline \frac renders at script size and is hard to read on phones; use the display size.
    const tex = displayMode ? source : source.replace(/\\frac(?![a-zA-Z])/g, "\\dfrac");
    return katex.renderToString(tex, { throwOnError: false, displayMode, strict: "ignore", trust: false, maxExpand: 1000 });
  } catch {
    return `<code>${escapeHtml(source)}</code>`;
  }
}

/** Swaps every $...$ / $$...$$ for a placeholder; the rendered formulas go to `store`. */
function extractMath(text, store) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && text[i + 1] === "$") {
      out += "$";
      i += 2;
      continue;
    }
    if (ch === "$") {
      const display = text[i + 1] === "$";
      const open = display ? 2 : 1;
      const close = text.indexOf(display ? "$$" : "$", i + open);
      const source = close === -1 ? "" : text.slice(i + open, close).trim();
      if (source) {
        store.push(renderTex(source, display));
        out += `${MARK}${store.length - 1}${MARK}`;
        i = close + open;
        continue;
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

function restoreMath(html, store) {
  return html.replace(new RegExp(`${MARK}(\\d+)${MARK}`, "g"), (_, index) => store[Number(index)] ?? "");
}

function inline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

function blockHtml(block) {
  const html = [];
  let list = null;
  let para = [];
  const flushPara = () => {
    if (para.length) html.push(`<p>${para.map(inline).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(item)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };
  for (const line of block.split("\n")) {
    // "### Title" headings, "---" rules and "> " quotes (AI answers), like a modern AI chat.
    const heading = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushPara();
      flushList();
      const level = Math.min(heading[1].length + 2, 5);
      html.push(`<h${level} class="mx-h">${inline(heading[2])}</h${level}>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushPara();
      flushList();
      html.push("<hr>");
      continue;
    }
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      flushPara();
      flushList();
      html.push(`<blockquote>${inline(quote[1])}</blockquote>`);
      continue;
    }
    const tag = BULLET.test(line) ? "ul" : NUMBERED.test(line) ? "ol" : null;
    if (tag) {
      flushPara();
      if (!list || list.tag !== tag) {
        flushList();
        list = { tag, items: [] };
      }
      list.items.push(line.replace(tag === "ul" ? BULLET : NUMBERED, ""));
    } else if (list && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      flushList();
      if (line.trim()) para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return html.join("");
}

const CODE = "\u0001";

/** ```lang … ``` blocks become placeholders first, so $ and blank lines inside stay code. */
function extractCode(text, codes) {
  return text.replace(/```[^\n`]*\n([\s\S]*?)(?:```|$)/g, (_, body) => {
    codes.push(`<pre class="mx-code"><code>${escapeHtml(body.replace(/\n$/, ""))}</code></pre>`);
    return `\n\n${CODE}${codes.length - 1}${CODE}\n\n`;
  });
}

function restoreCode(html, codes) {
  return html.replace(new RegExp(`(?:<p>)?${CODE}(\\d+)${CODE}(?:</p>)?`, "g"), (_, index) => codes[Number(index)] ?? "");
}

/** Markdown + LaTeX → safe HTML. `inlineOnly` keeps it inside one line (titles, options). */
export function mathToHtml(text, { inlineOnly = false } = {}) {
  const store = [];
  const codes = [];
  let raw = String(text ?? "").replace(/\r\n?/g, "\n");
  if (!inlineOnly) raw = extractCode(raw, codes);
  const source = extractMath(raw, store);
  const html = inlineOnly
    ? source.split("\n").map(inline).join("<br>")
    : source.split(/\n\s*\n/).map(blockHtml).join("");
  return restoreCode(restoreMath(html, store), codes);
}

/** Plain-text version for places without HTML (top bar, aria): drops $ and LaTeX commands. */
export function plainMath(text) {
  return String(text ?? "")
    .replace(/\$+/g, "")
    .replace(/\\(?:left|right|,|;|!)/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export default function MathText({ text, inline: inlineOnly = false, className = "" }) {
  const html = useMemo(() => mathToHtml(text, { inlineOnly }), [text, inlineOnly]);
  if (!text) return null;
  const Tag = inlineOnly ? "span" : "div";
  return <Tag className={`mx-text ${className}`.trim()} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A bare LaTeX formula, centred in display mode (formula blocks). */
export function MathFormula({ tex, className = "" }) {
  const html = useMemo(() => renderTex(String(tex ?? "").trim(), true), [tex]);
  if (!tex) return null;
  return <div className={`mx-formula-tex ${className}`.trim()} dangerouslySetInnerHTML={{ __html: html }} />;
}
