import { ScrollView, Text, View } from "react-native";

/* Yagona AI answers: a Markdown subset (**bold**, "- " and "1. " lists, paragraphs) with
   LaTeX ($...$ inline, $$...$$ on its own line). React Native has no KaTeX, so formulas
   become readable Unicode: x², √x, ½, ≤, ±, ∅ … in a highlighted math style. */

const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹", "+": "⁺", "-": "⁻", n: "ⁿ", x: "ˣ" };
const SUB = { 0: "₀", 1: "₁", 2: "₂", 3: "₃", 4: "₄", 5: "₅", 6: "₆", 7: "₇", 8: "₈", 9: "₉" };
const SYMBOLS = {
  "\\cdot": "·",
  "\\times": "×",
  "\\div": "÷",
  "\\pm": "±",
  "\\le": "≤",
  "\\leq": "≤",
  "\\ge": "≥",
  "\\geq": "≥",
  "\\neq": "≠",
  "\\ne": "≠",
  "\\approx": "≈",
  "\\varnothing": "∅",
  "\\emptyset": "∅",
  "\\in": "∈",
  "\\infty": "∞",
  "\\pi": "π",
  "\\alpha": "α",
  "\\beta": "β",
  "\\Rightarrow": "⇒",
  "\\to": "→",
  "\\quad": "  ",
  "\\,": " ",
  "\\ ": " ",
};

function mapChars(text, table) {
  return [...text].map((ch) => table[ch] ?? ch).join("");
}

/** LaTeX → readable Unicode (good enough for school maths). */
export function latexToText(tex) {
  let out = String(tex || "");
  out = out.replace(/\\(left|right|displaystyle|dfrac)\b/g, (m, word) => (word === "dfrac" ? "\\frac" : ""));
  out = out.replace(/\\mathbb\{R\}/g, "ℝ").replace(/\\text\{([^}]*)\}/g, "$1");
  // \frac{a}{b} (innermost first) → a/b, with brackets when a side is long
  for (let i = 0; i < 4; i += 1) {
    out = out.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, (_, a, b) => {
      const wrap = (s) => (/^[\w.√]+$/.test(s) ? s : `(${s})`);
      return `${wrap(a)}⁄${wrap(b)}`;
    });
    out = out.replace(/\\sqrt\{([^{}]*)\}/g, (_, a) => (a.length > 1 ? `√(${a})` : `√${a}`));
  }
  out = out.replace(/\^\{([^{}]*)\}/g, (_, a) => mapChars(a, SUP));
  out = out.replace(/\^(\w)/g, (_, a) => mapChars(a, SUP));
  out = out.replace(/_\{([^{}]*)\}/g, (_, a) => mapChars(a, SUB));
  out = out.replace(/_(\w)/g, (_, a) => mapChars(a, SUB));
  Object.entries(SYMBOLS)
    .sort((a, b) => b[0].length - a[0].length)
    .forEach(([key, value]) => {
      out = out.split(key).join(value);
    });
  out = out.replace(/\\([a-zA-Z]+)/g, "$1").replace(/[{}]/g, "");
  out = out.replace(/\s+/g, " ").replace(/\s*([=+−-])\s*/g, " $1 ").trim();
  // A minus right after "(", "=", "≈", "," or at the start is a sign, not an operation: −5.
  return out.replace(/(^|[(=≈,±]\s?)\s*[-−]\s+/g, "$1−").replace(/\(\s+/g, "(").trim();
}

/** Splits a line into text / bold / math pieces. */
function pieces(line) {
  const parts = [];
  const re = /(\$\$[^$]+\$\$|\$[^$]+\$|\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match;
  while ((match = re.exec(line))) {
    if (match.index > last) parts.push({ kind: "text", value: line.slice(last, match.index) });
    const token = match[0];
    if (token.startsWith("**")) parts.push({ kind: "bold", value: token.slice(2, -2) });
    else if (token.startsWith("`")) parts.push({ kind: "code", value: token.slice(1, -1) });
    else parts.push({ kind: "math", value: latexToText(token.replace(/^\$\$?|\$\$?$/g, "")) });
    last = match.index + token.length;
  }
  if (last < line.length) parts.push({ kind: "text", value: line.slice(last) });
  return parts;
}

function Line({ line, styles }) {
  return (
    <Text style={styles.text}>
      {pieces(line).map((part, index) =>
        part.kind === "bold" ? (
          <Text key={index} style={styles.bold}>
            {part.value}
          </Text>
        ) : part.kind === "code" ? (
          <Text key={index} style={styles.codeInline}>
            {` ${part.value} `}
          </Text>
        ) : part.kind === "math" ? (
          <Text key={index} style={styles.math}>
            {` ${part.value} `}
          </Text>
        ) : (
          <Text key={index}>{part.value}</Text>
        ),
      )}
    </Text>
  );
}

/** Splits the text into ```code``` blocks and ordinary Markdown blocks. */
function segments(text) {
  const out = [];
  const re = /```[^\n`]*\n([\s\S]*?)(?:```|$)/g;
  let last = 0;
  let match;
  while ((match = re.exec(text))) {
    if (match.index > last) out.push(...text.slice(last, match.index).split(/\n{2,}/));
    out.push({ code: match[1].replace(/\n$/, "") });
    last = match.index + match[0].length;
  }
  out.push(...text.slice(last).split(/\n{2,}/));
  return out.filter((item) => typeof item !== "string" || item.trim());
}

export default function MathRich({ text, styles }) {
  const blocks = segments(String(text || "").replace(/\r\n?/g, "\n"));
  return (
    <View style={styles.wrap}>
      {blocks.map((block, b) => {
        if (typeof block !== "string") {
          return (
            <ScrollView key={b} horizontal style={styles.code} showsHorizontalScrollIndicator={false}>
              <Text style={styles.codeText} selectable>
                {block.code}
              </Text>
            </ScrollView>
          );
        }
        const lines = block.split("\n").filter((l) => l.trim());
        return (
          <View key={b} style={styles.block}>
            {lines.map((line, i) => {
              // "### Title" headings, "---" rules and "> " quotes, like a modern AI chat.
              const heading = line.match(/^\s*(#{1,4})\s+(.+?)\s*#*\s*$/);
              if (heading) {
                return (
                  <Text key={i} style={[styles.text, styles.heading, i === 0 && b === 0 && styles.headingFirst]}>
                    {heading[2].replace(/\*\*/g, "")}
                  </Text>
                );
              }
              if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) return <View key={i} style={styles.rule} />;
              const quote = line.match(/^\s*>\s?(.*)$/);
              if (quote) {
                return (
                  <View key={i} style={styles.quote}>
                    <Line line={quote[1]} styles={styles} />
                  </View>
                );
              }
              const display = /^\s*\$\$[\s\S]+\$\$\s*$/.test(line);
              if (display) {
                return (
                  <View key={i} style={styles.display}>
                    <Text style={styles.displayText}>{latexToText(line.trim().slice(2, -2))}</Text>
                  </View>
                );
              }
              const bullet = line.match(/^\s*(-|\*|•)\s+(.*)$/);
              const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
              if (bullet || numbered) {
                return (
                  <View key={i} style={styles.item}>
                    <Text style={styles.marker}>{bullet ? "•" : `${numbered[1]}.`}</Text>
                    <View style={styles.itemBody}>
                      <Line line={bullet ? bullet[2] : numbered[2]} styles={styles} />
                    </View>
                  </View>
                );
              }
              return <Line key={i} line={line} styles={styles} />;
            })}
          </View>
        );
      })}
    </View>
  );
}
