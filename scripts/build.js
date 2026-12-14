#!/usr/bin/env node
// Builds the Travel eSIM Price Index (index.html, en/index.html, sitemap.xml, robots.txt)
// from the live eSIM SOS price feed. Node 18+, no dependencies.
// Usage: node scripts/build.js
const fs = require("fs");
const path = require("path");

const FEED = "https://esimsos.net/feeds/esim-prices.json";
const FEED_CSV = "https://esimsos.net/feeds/esim-prices.csv";
const REPO_CSV = "https://raw.githubusercontent.com/esimsos/travel-esim-prices/main/data/esim-prices.csv";
const GITHUB = "https://github.com/esimsos/travel-esim-prices";
const HF = "https://huggingface.co/datasets/esimsos/travel-esim-prices-by-country";
const DATA_PAGE = "https://esimsos.net/data";
const LICENSE = "https://creativecommons.org/licenses/by/4.0/";
const SITE = "https://esimsos.github.io/";
// Ручные страницы (только RU) лежат в репозитории как есть: сборка их не трогает, только ссылается с главной и кладёт в sitemap.
const STATIC_RU = [["otchet-osen-2026/", "Что приносит заказы eSIM-сервису: цифры eSIM SOS за осень 2026", "2026-12-14"]];
const OUT = path.join(__dirname, "..");

// Same 15 destinations as the travel-esim-prices README: top eSIM SOS demand plus Italy and Spain.
const TOP = ["TR", "TH", "AE", "EG", "CN", "VN", "GE", "IT", "KZ", "AM", "JP", "UZ", "ID", "BY", "ES"];
// English names as on esimsos.net/en/esim where they differ from Intl.DisplayNames.
const EN_NAMES = { TR: "Turkey", HK: "Hong Kong", MO: "Macau", CD: "DR Congo", CG: "Republic of the Congo", VC: "St Vincent and the Grenadines" };
const regionName = new Intl.DisplayNames(["en"], { type: "region" });
const enName = (c) => EN_NAMES[c] || regionName.of(c).replace(/ & /g, " and ");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const rub = (n) => `${Math.round(n).toLocaleString("ru-RU")}\u00a0₽`;
const rubEn = (n) => `${Math.round(n).toLocaleString("en-US")}\u00a0₽`;
const usd = (n) => `$${n.toFixed(2)}`;

function cheapest(plans, gb) {
  return plans
    .filter((p) => p.data_gb === gb)
    .sort((a, b) => a.price_usd - b.price_usd || b.validity_days - a.validity_days)[0];
}

function countries(feed) {
  const by = new Map();
  for (const p of feed.plans) {
    if (p.country_code === "RU") continue; // Russia is not a travel destination for this index
    if (!by.has(p.country_code)) by.set(p.country_code, []);
    by.get(p.country_code).push(p);
  }
  return [...by].map(([code, plans]) => ({
    code,
    ru: plans[0].country_ru,
    en: enName(code),
    slug: new URL(plans[0].url).pathname.split("/").pop(),
    g1: cheapest(plans, 1),
    g5: cheapest(plans, 5),
    g10: cheapest(plans, 10),
  }));
}

const T = {
  ru: {
    lang: "ru", locale: "ru_RU", url: SITE, home: "https://esimsos.net/",
    countryUrl: (c) => `https://esimsos.net/esim/${c.slug}`,
    name: (c) => c.ru,
    month: (d) => d.toLocaleString("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" }).replace(/\s*г\.$/, ""),
    h1: (m) => `Индекс цен на туристические eSIM — ${m}`,
    desc: (n) => `Цены туристических eSIM по ${n} ${n % 10 === 1 && n % 100 !== 11 ? "стране" : "странам"}: самый дешёвый пакет 1, 5 и 10 ГБ и цена за гигабайт. Открытые данные eSIM SOS, обновляются ежедневно, CC BY 4.0.`,
    lead: "Сколько стоит мобильный интернет за границей через eSIM: самые дешёвые пакеты 1, 5 и 10 ГБ по каждой стране и цена гигабайта. Только интернет, без номера телефона.",
    snap: (d, rate, n) => `Данные сняты ${d.toLocaleString("ru-RU", { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} UTC · курс ${rate.toLocaleString("ru-RU", { maximumFractionDigits: 2 })}\u00a0₽ за $1 · стран в индексе: ${n}`,
    alt: { href: "/en/", hreflang: "en", text: "English" },
    top: "Топ-15 направлений",
    topItem: (c) => `от ${rub(c.g1.price_rub)} за 1 ГБ${c.g10 ? ` · ${rub(c.g10.price_rub / 10)}/ГБ в пакете 10 ГБ` : ""}`,
    all: "Все страны",
    search: "Найти страну", searchPh: "Например, Турция или Japan", shown: "Показано стран:",
    cols: ["Страна", "1 ГБ", "5 ГБ", "10 ГБ", "За ГБ (пакет 10 ГБ)"],
    caption: "Самый дешёвый пакет ровно 1, 5 и 10 ГБ: цена и срок действия",
    cell: (p) => `<b>${rub(p.price_rub)}</b> <span class="d">${p.validity_days}\u00a0дн.${p.is_regional ? "\u00a0¹" : ""}</span>`,
    perGb: (p) => `<b>${rub(p.price_rub / 10)}</b> <span class="d">(${usd(p.price_usd / 10)})</span>`,
    note: "¹ Региональный пакет: тот же тариф работает и в соседних странах. Прочерк — пакета такого объёма для страны нет.",
    method: "Методика",
    methodItems: [
      "Цены — розничные цены eSIM SOS, те же, что на страницах стран на сайте. Оптовых цен и наценки в данных нет.",
      "Рубли пересчитаны из долларов по курсу, записанному в фиде (<code>rub_rate</code>), время проверки — <code>checked_at</code>.",
      "Для каждой страны взят самый дешёвый тариф ровно 1, 5 и 10 ГБ среди всех тарифов страны, включая региональные. При равной цене берётся более долгий срок.",
      "«За ГБ» — цена пакета 10 ГБ, делённая на 10.",
      "Топ-15 — направления по спросу у покупателей eSIM SOS (<code>orders_by_country</code> в открытых данных) плюс Италия и Испания.",
      "Пробный пакет в индекс не входит: это отдельное предложение, один на покупателя. Россия в индекс не входит.",
      "Страница пересобирается из живого фида раз в день. Цены меняются вместе с курсом — перед покупкой сверяйтесь со страницей страны.",
    ],
    source: "Источник",
    sourceItems: [
      `Открытые данные и методика сборки: <a href="${DATA_PAGE}">esimsos.net/data</a>`,
      `Фид цен: <a href="${FEED}">JSON</a> и <a href="${FEED_CSV}">CSV</a> (на сайте пересобирается каждые 30 минут)`,
      `Снимок данных на GitHub: <a href="${GITHUB}">esimsos/travel-esim-prices</a>`,
      `Набор на Hugging Face: <a href="${HF}">esimsos/travel-esim-prices-by-country</a>`,
    ],
    license: `Лицензия <a href="${LICENSE}" rel="license">CC BY 4.0</a>: можно использовать свободно, в том числе в коммерческих целях, с указанием источника — <b>eSIM SOS, ${DATA_PAGE}</b>.`,
    footer: "eSIM SOS — туристические eSIM",
    dsName: "Индекс цен на туристические eSIM",
    topName: "Топ-15 направлений: цены туристических eSIM",
  },
  en: {
    lang: "en", locale: "en_US", url: SITE + "en/", home: "https://esimsos.net/en",
    countryUrl: (c) => `https://esimsos.net/en/esim/${c.slug}`,
    name: (c) => c.en,
    month: (d) => d.toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
    h1: (m) => `Travel eSIM Price Index — ${m}`,
    desc: (n) => `Travel eSIM prices for ${n} countries: the cheapest 1, 5 and 10 GB plans and the price per GB, in USD and RUB. Open data by eSIM SOS, updated daily, CC BY 4.0.`,
    lead: "What mobile data abroad costs with a travel eSIM: the cheapest 1, 5 and 10 GB plans for every country and the price per gigabyte. Data only, no phone number.",
    snap: (d, rate, n) => `Data as of ${d.toISOString().slice(0, 16).replace("T", " ")} UTC · rate 1 USD = ${rate.toFixed(2)} RUB · countries in the index: ${n}`,
    alt: { href: "/", hreflang: "ru", text: "Русский" },
    top: "Top 15 destinations",
    topItem: (c) => `from ${usd(c.g1.price_usd)} for 1 GB${c.g10 ? ` · ${usd(c.g10.price_usd / 10)}/GB in a 10 GB plan` : ""}`,
    all: "All countries",
    search: "Find a country", searchPh: "e.g. Japan or Турция", shown: "Countries shown:",
    cols: ["Country", "1 GB", "5 GB", "10 GB", "Per GB (10 GB plan)"],
    caption: "Cheapest plan of exactly 1, 5 and 10 GB: price and validity",
    cell: (p) => `<b>${usd(p.price_usd)}</b> <span class="d">${rubEn(p.price_rub)} · ${p.validity_days}\u00a0d${p.is_regional ? "\u00a0¹" : ""}</span>`,
    perGb: (p) => `<b>${usd(p.price_usd / 10)}</b> <span class="d">(${rubEn(p.price_rub / 10)})</span>`,
    note: "¹ Regional plan: the same plan also works in neighboring countries. A dash means there is no plan of that size for the country.",
    method: "Methodology",
    methodItems: [
      "Prices are eSIM SOS retail prices, the same as on the site's country pages. No wholesale prices or margins.",
      "Ruble prices are converted from USD at the rate stored in the feed (<code>rub_rate</code>); the check time is <code>checked_at</code>.",
      "For each country the table takes the cheapest plan of exactly 1, 5 and 10 GB among all plans for that country, regional ones included. On a price tie the longer validity wins.",
      "“Per GB” is the 10 GB plan price divided by 10.",
      "Top 15: destinations by eSIM SOS customer demand (<code>orders_by_country</code> in the open data), plus Italy and Spain.",
      "The trial package is not in the index: it is a separate one-per-customer offer. Russia is not included.",
      "The page is rebuilt from the live feed once a day. Prices move with the exchange rate, so check the country page before buying.",
    ],
    source: "Source",
    sourceItems: [
      `Open data and how it is collected (in Russian): <a href="${DATA_PAGE}">esimsos.net/data</a>`,
      `Price feed: <a href="${FEED}">JSON</a> and <a href="${FEED_CSV}">CSV</a> (rebuilt on the site every 30 minutes)`,
      `Data snapshot on GitHub: <a href="${GITHUB}">esimsos/travel-esim-prices</a>`,
      `Dataset on Hugging Face: <a href="${HF}">esimsos/travel-esim-prices-by-country</a>`,
    ],
    license: `License <a href="${LICENSE}" rel="license">CC BY 4.0</a>: free to use, including commercially, with attribution — <b>eSIM SOS, ${DATA_PAGE}</b>.`,
    footer: "eSIM SOS — travel eSIMs",
    dsName: "Travel eSIM Price Index",
    topName: "Top 15 destinations: travel eSIM prices",
  },
};

const CSS = `:root{--a:#c4246b;--t:#1b1b22;--m:#6a6a75;--b:#e6e6ec;--s:#f6f6f9}
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--t);background:#fff}
.w{max-width:1100px;margin:0 auto;padding:20px 16px}
a{color:var(--a);text-underline-offset:2px}
header .w{display:flex;justify-content:space-between;align-items:center;padding-bottom:0}
.brand{font-weight:700;color:var(--t);text-decoration:none}.brand span{color:var(--a)}
h1{font-size:clamp(1.6rem,4.2vw,2.4rem);line-height:1.15;margin:.3em 0 .4em;letter-spacing:-.01em}
h2{font-size:1.3rem;margin:2em 0 .6em}
.lead{font-size:1.08rem;max-width:760px;margin:0 0 .6em}
.meta{color:var(--m);font-size:.92rem;margin:0}
.top{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}
.top li{border:1px solid var(--b);border-radius:10px;padding:10px 12px;font-size:.92rem;color:var(--m)}
.top a{display:block;font-weight:600;font-size:1rem}
label{display:block;font-weight:600;margin-bottom:6px}
input{width:100%;max-width:380px;font:inherit;padding:10px 12px;border:1px solid #cfcfd8;border-radius:8px}
input:focus{outline:2px solid var(--a);outline-offset:1px;border-color:var(--a)}
.cnt{color:var(--m);font-size:.9rem;margin:8px 0}
.tw{overflow-x:auto;border:1px solid var(--b);border-radius:10px;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%;min-width:680px;font-variant-numeric:tabular-nums}
caption{text-align:left;padding:10px 12px;color:var(--m);font-size:.9rem}
th,td{padding:8px 12px;text-align:right;border-top:1px solid var(--b);white-space:nowrap}
thead th{background:var(--s);font-size:.85rem;color:var(--m);font-weight:600}
th:first-child,td:first-child{text-align:left;position:sticky;left:0;background:#fff}
thead th:first-child{background:var(--s)}
tbody tr:hover td{background:#fdf1f6}
td a{color:var(--t);font-weight:600;text-decoration-color:var(--a)}
.d{color:var(--m);font-size:.85em}
.note{color:var(--m);font-size:.88rem}
ul.l{padding-left:1.2em}ul.l li{margin:.35em 0}
code{background:var(--s);padding:1px 5px;border-radius:4px;font-size:.88em}
footer{border-top:1px solid var(--b);margin-top:40px;color:var(--m);font-size:.92rem}
@media (max-width:600px){body{font-size:15px}th,td{padding:7px 9px}}`;

const JS = `(function(){var q=document.getElementById("q"),n=document.getElementById("n"),rows=[].slice.call(document.querySelectorAll("#t tbody tr"));
q.addEventListener("input",function(){var v=q.value.trim().toLowerCase().replace(/ё/g,"е"),k=0;
rows.forEach(function(r){var s=!v||r.dataset.q.indexOf(v)>-1;r.hidden=!s;if(s)k++});n.textContent=k})})();`;

function page(L, list, feed, months = []) {
  const d = new Date(feed.checked_at);
  const month = L.month(d);
  const h1 = L.h1(month);
  const desc = L.desc(list.length);
  const sorted = [...list].sort((a, b) => L.name(a).localeCompare(L.name(b), L.lang));
  const top = TOP.map((c) => list.find((x) => x.code === c)).filter(Boolean);
  const cell = (p) => (p ? L.cell(p) : "—");

  const rows = sorted.map((c) => {
    const q = `${c.ru} ${c.en} ${c.code} ${c.slug}`.toLowerCase().replace(/ё/g, "е");
    return `<tr data-q="${esc(q)}"><td><a href="${L.countryUrl(c)}">${esc(L.name(c))}</a></td><td>${cell(c.g1)}</td><td>${cell(c.g5)}</td><td>${cell(c.g10)}</td><td>${c.g10 ? L.perGb(c.g10) : "—"}</td></tr>`;
  }).join("\n");

  const dataset = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `${L.dsName} — ${month}`,
    description: desc,
    url: L.url,
    inLanguage: L.lang,
    isAccessibleForFree: true,
    license: LICENSE,
    creator: { "@type": "Organization", name: "eSIM SOS", url: "https://esimsos.net" },
    sameAs: [GITHUB, HF],
    distribution: [
      { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: FEED },
      { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: REPO_CSV },
    ],
    temporalCoverage: feed.checked_at.slice(0, 10),
    dateModified: feed.checked_at,
  };
  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: L.topName,
    numberOfItems: top.length,
    itemListElement: top.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: L.name(c), url: L.countryUrl(c) })),
  };

  return `<!DOCTYPE html>
<html lang="${L.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(h1)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${L.url}">
<link rel="alternate" hreflang="ru" href="${T.ru.url}">
<link rel="alternate" hreflang="en" href="${T.en.url}">
<link rel="alternate" hreflang="x-default" href="${T.ru.url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="eSIM SOS">
<meta property="og:title" content="${esc(h1)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${L.url}">
<meta property="og:locale" content="${L.locale}">
<meta property="og:locale:alternate" content="${L.lang === "ru" ? T.en.locale : T.ru.locale}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#e0307e">
<style>${CSS}</style>
${ld(dataset)}
${ld(itemList)}
</head>
<body>
<header><div class="w"><a class="brand" href="${L.url}">eSIM <span>SOS</span> · Index</a><a href="${L.alt.href}" hreflang="${L.alt.hreflang}" lang="${L.alt.hreflang}">${L.alt.text}</a></div></header>
<main class="w">
<h1>${esc(h1)}</h1>
<p class="lead">${L.lead}</p>
<p class="meta">${L.snap(d, feed.rub_rate, list.length)}</p>

<h2>${L.top}</h2>
<ol class="top">
${top.map((c) => `<li><a href="${L.countryUrl(c)}">${esc(L.name(c))}</a> ${L.topItem(c)}</li>`).join("\n")}
</ol>

${months.length ? `<h2>${R[L.lang].reports}</h2>
<ul class="l">
${months.map((m) => `<li><a href="${L.lang === "ru" ? "/" : "/en/"}${m}/">${esc(R[L.lang].h1(L.month(new Date(m + "-15T00:00:00Z"))))}</a></li>`).join("\n")}
</ul>` : ""}
${L.lang === "ru" ? `<h2>Исследования</h2>
<ul class="l">
${STATIC_RU.map(([p, t]) => `<li><a href="/${p}">${esc(t)}</a></li>`).join("\n")}
</ul>` : ""}

<h2 id="all">${L.all}</h2>
<label for="q">${L.search}</label>
<input id="q" type="search" placeholder="${esc(L.searchPh)}" autocomplete="off">
<p class="cnt">${L.shown} <span id="n">${list.length}</span></p>
<div class="tw">
<table id="t">
<caption>${L.caption}</caption>
<thead><tr>${L.cols.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>
<p class="note">${L.note}</p>

<h2>${L.method}</h2>
<ul class="l">
${L.methodItems.map((x) => `<li>${x}</li>`).join("\n")}
</ul>

<h2>${L.source}</h2>
<ul class="l">
${L.sourceItems.map((x) => `<li>${x}</li>`).join("\n")}
</ul>
<p>${L.license}</p>
</main>
<footer><div class="w"><a href="${L.home}">${L.footer}</a></div></footer>
<script>${JS}</script>
</body>
</html>
`;
}

// Monthly report: /YYYY-MM/ and /en/YYYY-MM/. Rebuilt daily while the month lasts, then frozen
// (next month writes a new folder), so citations of a month's figures keep working.
const po = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "стране" : "странам"}`;
const R = {
  ru: {
    h1: (m) => `Индекс цен eSIM: отчёт за ${m}`,
    desc: (s) => `Медианная цена гигабайта туристической eSIM — ${rub(s.medRub)} (${usd(s.medUsd)}) по ${po(s.n)}. Самые дешёвые и самые дорогие страны, цены в топ-15 направлений. Открытые данные eSIM SOS, CC BY 4.0.`,
    keyH: "Главное",
    key: (s, top) => [
      `Медианная цена 1 ГБ в пакете 10 ГБ по ${po(s.n)} — <b>${rub(s.medRub)}</b> (${usd(s.medUsd)}).`,
      `Дешевле всего гигабайт в стране «${esc(s.cheap.ru)}» — ${rub(s.cheap.g10.price_rub / 10)}, дороже всего в стране «${esc(s.dear.ru)}» — ${rub(s.dear.g10.price_rub / 10)}.`,
      `Самое дешёвое из топ-15 направлений — ${esc(top[0].ru)}: ${rub(top[0].g10.price_rub / 10)} за ГБ; самое дорогое — ${esc(top[top.length - 1].ru)}: ${rub(top[top.length - 1].g10.price_rub / 10)}.`,
    ],
    change: (d, prevMonth) => d === null ? "Это первый выпуск отчёта; сравнение с прошлым месяцем появится в следующем." : `По сравнению с отчётом за ${prevMonth} медианная цена гигабайта ${d === 0 ? "не изменилась" : `${d > 0 ? "выросла" : "снизилась"} на ${Math.abs(d).toFixed(1).replace(".", ",")} % (в долларах)`}.`,
    topH: "Топ-15 направлений по цене гигабайта", cheapH: "10 стран с самым дешёвым гигабайтом", tie: (n, p) => `Гигабайт за ${rub(p)} — в ${n} ${n % 10 === 1 && n % 100 !== 11 ? "стране" : "странах"} (в основном европейский региональный тариф), в таблице показана часть из них — полный список в <a href="${SITE}#all">общей таблице</a>.`, nStr: (n) => `стран с пакетом 10 ГБ: ${n}`, dearH: "10 стран с самым дорогим гигабайтом",
    cols: ["Страна", "За ГБ (пакет 10 ГБ)", "Пакет 10 ГБ"],
    row: (c) => [rub(c.g10.price_rub / 10) + ` <span class="d">(${usd(c.g10.price_usd / 10)})</span>`, `${rub(c.g10.price_rub)} <span class="d">${c.g10.validity_days} дн.</span>`],
    back: (m) => `Полная таблица по всем странам: <a href="${SITE}">Индекс цен на туристические eSIM</a>. Методика — там же. Данные сняты ${m}.`,
    cite: (m, url) => `Как ссылаться: eSIM SOS, «Индекс цен eSIM: отчёт за ${m}», ${url}, CC BY 4.0.`,
    reports: "Отчёты по месяцам",
  },
  en: {
    h1: (m) => `Travel eSIM Price Index: ${m} report`,
    desc: (s) => `The median price of 1 GB of travel eSIM data is ${usd(s.medUsd)} (${rubEn(s.medRub)}) across ${s.n} countries. Cheapest and most expensive countries, prices in the top 15 destinations. Open data by eSIM SOS, CC BY 4.0.`,
    keyH: "Key findings",
    key: (s, top) => [
      `Median price of 1 GB in a 10 GB plan across ${s.n} countries: <b>${usd(s.medUsd)}</b> (${rubEn(s.medRub)}).`,
      `Cheapest gigabyte: ${esc(s.cheap.en)}, ${usd(s.cheap.g10.price_usd / 10)}. Most expensive: ${esc(s.dear.en)}, ${usd(s.dear.g10.price_usd / 10)}.`,
      `Cheapest of the top 15 destinations: ${esc(top[0].en)}, ${usd(top[0].g10.price_usd / 10)} per GB; most expensive: ${esc(top[top.length - 1].en)}, ${usd(top[top.length - 1].g10.price_usd / 10)}.`,
    ],
    change: (d, prevMonth) => d === null ? "This is the first issue of the report; a month-over-month comparison starts with the next one." : `Compared with the ${prevMonth} report, the median price per GB ${d === 0 ? "did not change" : `${d > 0 ? "rose" : "fell"} by ${Math.abs(d).toFixed(1)}% (in USD)`}.`,
    topH: "Top 15 destinations by price per GB", cheapH: "10 countries with the cheapest gigabyte", tie: (n, p) => `${n} countries cost ${usd(p)} per GB (mostly the European regional plan); the table shows some of them, see the <a href="${SITE}en/#all">full table</a> for all.`, nStr: (n) => `countries with a 10 GB plan: ${n}`, dearH: "10 countries with the most expensive gigabyte",
    cols: ["Country", "Per GB (10 GB plan)", "10 GB plan"],
    row: (c) => [usd(c.g10.price_usd / 10) + ` <span class="d">(${rubEn(c.g10.price_rub / 10)})</span>`, `${usd(c.g10.price_usd)} <span class="d">${c.g10.validity_days} d</span>`],
    back: (m) => `Full table for every country: <a href="${SITE}en/">Travel eSIM Price Index</a>, methodology included. Data as of ${m}.`,
    cite: (m, url) => `How to cite: eSIM SOS, “Travel eSIM Price Index: ${m} report”, ${url}, CC BY 4.0.`,
    reports: "Monthly reports",
  },
};

function summary(list) {
  const g = list.filter((c) => c.g10).sort((a, b) => a.g10.price_usd - b.g10.price_usd);
  const mid = (f) => { const v = g.map(f); const i = v.length >> 1; return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2; };
  return { n: g.length, sorted: g, cheap: g[0], dear: g[g.length - 1], medUsd: mid((c) => c.g10.price_usd / 10), medRub: mid((c) => c.g10.price_rub / 10) };
}

function report(L, R, list, feed, ym, prev, published) {
  const s = summary(list);
  const d = new Date(feed.checked_at);
  const month = L.month(d);
  const url = (L.lang === "ru" ? SITE : SITE + "en/") + ym + "/";
  const h1 = R.h1(month);
  const desc = R.desc(s);
  const top = TOP.map((c) => s.sorted.find((x) => x.code === c)).filter(Boolean).sort((a, b) => a.g10.price_usd - b.g10.price_usd);
  const delta = prev && prev.medUsd ? Math.round((s.medUsd / prev.medUsd - 1) * 1000) / 10 : null;
  const prevMonth = prev ? L.month(new Date(prev.checked_at)) : "";
  const table = (rows) => `<div class="tw"><table><thead><tr>${R.cols.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>
${rows.map((c) => `<tr><td><a href="${L.countryUrl(c)}">${esc(L.name(c))}</a></td>${R.row(c).map((x) => `<td>${x}</td>`).join("")}</tr>`).join("\n")}
</tbody></table></div>`;
  const article = {
    "@context": "https://schema.org", "@type": "Report", headline: h1, description: desc, url, inLanguage: L.lang,
    datePublished: published, dateModified: feed.checked_at, license: LICENSE,
    author: { "@type": "Organization", name: "eSIM SOS", url: "https://esimsos.net" },
    publisher: { "@type": "Organization", name: "eSIM SOS", url: "https://esimsos.net" },
    isBasedOn: FEED,
  };
  return `<!DOCTYPE html>
<html lang="${L.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(h1)}</title>
<meta name="description" content="${esc(desc.replace(/<[^>]+>/g, ""))}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="ru" href="${SITE}${ym}/">
<link rel="alternate" hreflang="en" href="${SITE}en/${ym}/">
<meta property="og:type" content="article">
<meta property="og:site_name" content="eSIM SOS">
<meta property="og:title" content="${esc(h1)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta name="theme-color" content="#e0307e">
<style>${CSS}</style>
${ld(article)}
</head>
<body>
<header><div class="w"><a class="brand" href="${L.url}">eSIM <span>SOS</span> · Index</a><a href="${L.lang === "ru" ? `/en/${ym}/` : `/${ym}/`}" hreflang="${L.alt.hreflang}" lang="${L.alt.hreflang}">${L.alt.text}</a></div></header>
<main class="w">
<h1>${esc(h1)}</h1>
<p class="meta">${L.snap(d, feed.rub_rate, s.n).replace(/(стран в индексе|countries in the index): \d+/, R.nStr(s.n))}</p>
<h2>${R.keyH}</h2>
<ul class="l">
${R.key(s, top).map((x) => `<li>${x}</li>`).join("\n")}
<li>${R.change(delta, prevMonth)}</li>
</ul>
<h2>${R.topH}</h2>
${table(top)}
<h2>${R.cheapH}</h2>
${table(s.sorted.slice(0, 10))}
${(() => { const p = s.sorted[9].g10, n = s.sorted.filter((c) => c.g10.price_usd === p.price_usd).length; return n > 1 && s.sorted[10]?.g10.price_usd === p.price_usd ? `<p class="note">${R.tie(n, L.lang === "ru" ? p.price_rub / 10 : p.price_usd / 10)}</p>` : ""; })()}
<h2>${R.dearH}</h2>
${table(s.sorted.slice(-10).reverse())}
<p class="note">${R.back(L.snap(d, feed.rub_rate, s.n).split(" · ")[0].replace(/^(Данные сняты|Data as of) /, ""))}</p>
<p class="note">${R.cite(month, url)}</p>
<p>${L.license}</p>
</main>
<footer><div class="w"><a href="${L.home}">${L.footer}</a></div></footer>
</body>
</html>
`;
}

async function main() {
  const res = await fetch(FEED);
  if (!res.ok) throw new Error(`${FEED}: HTTP ${res.status}`);
  const feed = await res.json();
  if (!Array.isArray(feed.plans) || feed.plans.length < 100 || !feed.checked_at || !feed.rub_rate) {
    throw new Error("feed looks incomplete, nothing written");
  }
  const list = countries(feed);
  const day = feed.checked_at.slice(0, 10);
  const ym = day.slice(0, 7);
  const pm = new Date(`${ym}-01T00:00:00Z`); pm.setUTCMonth(pm.getUTCMonth() - 1);
  const prevFile = path.join(OUT, pm.toISOString().slice(0, 7), "summary.json");
  const prev = fs.existsSync(prevFile) ? JSON.parse(fs.readFileSync(prevFile, "utf8")) : null;
  const s = summary(list);
  const curFile = path.join(OUT, ym, "summary.json");
  const published = (fs.existsSync(curFile) && JSON.parse(fs.readFileSync(curFile, "utf8")).published) || day;
  for (const dir of [ym, path.join("en", ym)]) fs.mkdirSync(path.join(OUT, dir), { recursive: true });
  fs.writeFileSync(path.join(OUT, ym, "index.html"), report(T.ru, R.ru, list, feed, ym, prev, published));
  fs.writeFileSync(path.join(OUT, "en", ym, "index.html"), report(T.en, R.en, list, feed, ym, prev, published));
  fs.writeFileSync(path.join(OUT, ym, "summary.json"), JSON.stringify({
    published, checked_at: feed.checked_at, rub_rate: feed.rub_rate, countries: s.n, medUsd: s.medUsd, medRub: s.medRub,
    perGbUsd: Object.fromEntries(s.sorted.map((c) => [c.code, Math.round(c.g10.price_usd * 100) / 1000])),
  }, null, 1) + "\n");
  const months = fs.readdirSync(OUT).filter((f) => /^\d{4}-\d{2}$/.test(f)).sort().reverse();
  // Frozen months keep the date of their last snapshot, not today.
  const lastmod = (m) => { const f = path.join(OUT, m, "summary.json"); return m !== ym && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")).checked_at.slice(0, 10) : day; };

  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[["", day], ...months.map((m) => [m + "/", lastmod(m)])].flatMap(([a, lm]) => [[SITE + a, a, lm], [SITE + "en/" + a, a, lm]]).map(([u, a, lm]) => `<url><loc>${u}</loc><lastmod>${lm}</lastmod>
<xhtml:link rel="alternate" hreflang="ru" href="${SITE}${a}"/><xhtml:link rel="alternate" hreflang="en" href="${SITE}en/${a}"/></url>`).join("\n")}
${STATIC_RU.map(([p, , lm]) => `<url><loc>${SITE}${p}</loc><lastmod>${lm}</lastmod></url>`).join("\n")}
</urlset>
`;

  fs.mkdirSync(path.join(OUT, "en"), { recursive: true });
  fs.writeFileSync(path.join(OUT, "index.html"), page(T.ru, list, feed, months));
  fs.writeFileSync(path.join(OUT, "en", "index.html"), page(T.en, list, feed, months));
  fs.writeFileSync(path.join(OUT, "sitemap.xml"), sitemap);
  fs.writeFileSync(path.join(OUT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
  console.log(`${list.length} countries, ${feed.plans.length} plans, checked_at ${feed.checked_at}, rub_rate ${feed.rub_rate}`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
