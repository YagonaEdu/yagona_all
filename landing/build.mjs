// Сборка для хостинга (Vercel и др.): собирает сайт в dist/.
// Из index.html и словаря T в app.js получаются готовые страницы /uz/, /ru/, /en/,
// чтобы поисковики и соцсети видели текст каждого языка без JavaScript.
// Никаких зависимостей, только Node.js.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const OUT = "dist";
const SITE = "https://yagona.app";
const DEFAULT = "uz";
// Коды подтверждения из Google Search Console и Яндекс Вебмастера (только значение content="…")
const VERIFY = { google: "", yandex: "" };
const LANGS = {
  uz: { locale: "uz_UZ", og: "og.jpg" },
  ru: { locale: "ru_RU", og: "og-ru.jpg" },
  en: { locale: "en_US", og: "og-en.jpg" },
};
const FILES = ["styles.css", "mark.css", "mark.js", "app.js", "demo.js", "motion.js", "404.html", "manifest.webmanifest", "assets"];
// Страницы прежнего сайта (политика, оферта, блог, обновления): копируются как есть, адреса те же
const OLD_PAGES = "pages";
const OLD_IN_SITEMAP = ["ru/blog/", "ru/blog/s-excel-na-crm-za-nedelyu/", "uz/blog/", "ru/updates/", "uz/updates/"];

function fail(message) {
  console.error(message);
  process.exit(1);
}
for (const f of ["index.html", ...FILES]) if (!existsSync(f)) fail(`Нет файла: ${f}`);

const source = readFileSync("index.html", "utf8").replaceAll("\r\n", "\n");
const dict = readFileSync("app.js", "utf8").replaceAll("\r\n", "\n").match(/\n  var T = (\{\n[\s\S]*?\n  \});\n/);
if (!dict) fail("В app.js не найден словарь T");
const T = new Function(`return ${dict[1]}`)();

const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const unesc = (s) => s.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&nbsp;", " ").replaceAll("&amp;", "&");
const url = (lang) => `${SITE}/${lang}/`;

function translate(lang) {
  if (lang === DEFAULT) return source;
  const word = (key) => T[lang][key] ?? fail(`Нет перевода ${lang}: ${key}`);
  let done = 0;
  const html = source
    .replace(/(<(\w+)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/g, (_, open, tag, key, text, close) => (done++, open + esc(word(key)) + close))
    .replace(/alt="[^"]*" data-i18n-alt="([^"]+)"/g, (_, key) => `alt="${esc(word(key))}" data-i18n-alt="${key}"`)
    .replace(/<title>[^<]*/, () => `<title>${esc(word("metaTitle"))}`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, start) => start + esc(word("metaDesc")));
  const all = source.match(/\bdata-i18n="/g).length;
  if (done !== all) fail(`${lang}: переведено ${done} из ${all} текстов`);
  return html;
}

function schema(html, lang, title, description) {
  const text = (key) => unesc(html.match(new RegExp(`data-i18n="${key}"[^>]*>([^<]*)`))[1]);
  const prices = [...html.matchAll(/class="tier"[^>]*>.*?<b[^>]*>([^<]*)<\/b>/g)].map((m) => Number(m[1].replace(/\D/g, "")));
  if (!prices.length || prices.some((p) => !p)) fail("Не удалось прочитать цены из index.html");
  const faq = [...html.matchAll(/data-i18n="(q\d+)"/g)].map((m) => m[1]);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE}/#organization`,
        name: "Yagona",
        url: `${SITE}/`,
        logo: { "@type": "ImageObject", url: `${SITE}/assets/icon-512.png`, width: 512, height: 512 },
        email: "hello@yagona.app",
        sameAs: ["https://t.me/yagona_app"],
        contactPoint: { "@type": "ContactPoint", contactType: "sales", telephone: "+998946484450", areaServed: "UZ", availableLanguage: ["uz", "ru", "en"] },
      },
      { "@type": "WebSite", "@id": `${SITE}/#website`, name: "Yagona", alternateName: ["Yagona CRM", "yagona.app"], url: `${SITE}/`, inLanguage: Object.keys(LANGS), publisher: { "@id": `${SITE}/#organization` } },
      { "@type": "WebPage", "@id": `${url(lang)}#page`, url: url(lang), name: title, description, inLanguage: lang, isPartOf: { "@id": `${SITE}/#website` }, about: { "@id": `${SITE}/#app` } },
      {
        "@type": "SoftwareApplication",
        "@id": `${SITE}/#app`,
        name: "Yagona",
        description,
        url: url(lang),
        image: `${SITE}/assets/${LANGS[lang].og}`,
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        publisher: { "@id": `${SITE}/#organization` },
        offers: { "@type": "AggregateOffer", priceCurrency: "UZS", lowPrice: Math.min(...prices), offerCount: prices.length, url: `${url(lang)}#pricing` },
      },
      {
        "@type": "FAQPage",
        "@id": `${url(lang)}#faq`,
        inLanguage: lang,
        mainEntity: faq.map((q) => ({ "@type": "Question", name: text(q), acceptedAnswer: { "@type": "Answer", text: text(`${q}a`) } })),
      },
    ],
  };
}

function page(lang, base) {
  let html = translate(lang);
  const title = unesc(html.match(/<title>([^<]*)/)[1]);
  const description = unesc(html.match(/<meta name="description" content="([^"]*)/)[1]);
  const image = `${SITE}/assets/${LANGS[lang].og}`;
  const og = (property, content) => `<meta property="og:${property}" content="${esc(content)}" />`;
  const head = [
    `<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />`,
    VERIFY.google && `<meta name="google-site-verification" content="${esc(VERIFY.google)}" />`,
    VERIFY.yandex && `<meta name="yandex-verification" content="${esc(VERIFY.yandex)}" />`,
    `<link rel="canonical" href="${url(lang)}" />`,
    ...Object.keys(LANGS).map((l) => `<link rel="alternate" hreflang="${l}" href="${url(l)}" />`),
    `<link rel="alternate" hreflang="x-default" href="${url(DEFAULT)}" />`,
    og("type", "website"),
    og("site_name", "Yagona"),
    og("title", title),
    og("description", description),
    og("url", url(lang)),
    og("image", image),
    og("image:type", "image/jpeg"),
    og("image:width", "1200"),
    og("image:height", "630"),
    og("image:alt", title),
    og("locale", LANGS[lang].locale),
    ...Object.keys(LANGS).filter((l) => l !== lang).map((l) => og("locale:alternate", LANGS[l].locale)),
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<link rel="manifest" href="${base}manifest.webmanifest" />`,
    `<script type="application/ld+json">${JSON.stringify(schema(html, lang, title, description)).replaceAll("<", "\\u003c")}</script>`,
  ].filter(Boolean).join("\n  ");
  if (!/<!-- seo:.*-->/.test(html)) fail("В index.html нет строки <!-- seo: … -->");
  html = html
    .replace(/<!-- seo:.*-->/, () => head)
    .replace(/<html lang="\w+">/, `<html lang="${lang}" data-ready data-base="${base}">`)
    .replace(/<a href="\?lang=(\w+)"([^>]*?)( aria-current="page")?>/g, (_, l, rest) => `<a href="${base}${l}/"${rest}${l === lang ? ' aria-current="page"' : ""}>`);
  html = html.replace(/href="https:\/\/yagona\.app\/uz\/(privacy|offer)\/"/g, (_, name) => `href="${base}${lang}/${name}/"`);
  // the page sits one folder deeper: paths to files get "../"
  return html
    .replace(/((?:src|href)=")(assets\/|[\w-]+\.(?:css|js)")/g, (_, attr, path) => attr + base + path)
    .replace(/srcset="[^"]*"/g, (m) => m.replaceAll("assets/", `${base}assets/`));
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const f of FILES) {
  // the original PNG screenshots stay in the repository, the site uses their WebP copies
  cpSync(f, `${OUT}/${f}`, { recursive: true, filter: (src) => !/screens[\\/].*\.png$|yagona-mark\.png$/.test(src) });
}
cpSync("assets/favicon.ico", `${OUT}/favicon.ico`);
cpSync(OLD_PAGES, OUT, { recursive: true });
for (const path of OLD_IN_SITEMAP) if (!existsSync(`${OUT}/${path}index.html`)) fail(`Нет страницы: ${path}`);
for (const lang of Object.keys(LANGS)) {
  mkdirSync(`${OUT}/${lang}`, { recursive: true });
  writeFileSync(`${OUT}/${lang}/index.html`, page(lang, "../"));
}
// "/" обычно переадресует хостинг (vercel.json); без этого там та же страница с canonical на /uz/
writeFileSync(`${OUT}/index.html`, page(DEFAULT, ""));

const today = new Date().toISOString().slice(0, 10);
const alternates = [...Object.keys(LANGS).map((l) => [l, l]), ["x-default", DEFAULT]].map(([code, l]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${url(l)}" />`).join("\n");
writeFileSync(
  `${OUT}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${Object.keys(LANGS).map((l) => `  <url>\n    <loc>${url(l)}</loc>\n    <lastmod>${today}</lastmod>\n${alternates}\n  </url>`).join("\n")}\n${OLD_IN_SITEMAP.map((path) => `  <url>\n    <loc>${SITE}/${path}</loc>\n  </url>`).join("\n")}\n</urlset>\n`,
);
writeFileSync(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`Готово: ${Object.keys(LANGS).map((l) => `/${l}/`).join(", ")}, sitemap.xml и robots.txt в ${OUT}/`);
