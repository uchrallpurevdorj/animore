// Builds crawlable static pages for search engines: /anime/ (index), /anime/<id>/ (one per title) and /sitemap.xml.
// The app itself is a hash-routed SPA, so Google only sees one page without these.
// Run: node scripts/build-seo.mjs   (Node 18+, no dependencies; GitHub Actions runs it daily)
// Test without network: ANIMORE_FIXTURE=path/to/fixture.json node scripts/build-seo.mjs
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://animore.studio';
const API = 'https://graphql.anilist.co';
const PER_LIST = 50;

const GENRE_MN = {
  'Action': 'Үйлдэл', 'Adventure': 'Адал явдал', 'Comedy': 'Инээдмийн', 'Drama': 'Драма', 'Ecchi': 'Эччи', 'Fantasy': 'Уран зөгнөлт',
  'Horror': 'Аймшигт', 'Mahou Shoujo': 'Ид шидийн охин', 'Mecha': 'Мека', 'Music': 'Хөгжим', 'Mystery': 'Нууцлаг',
  'Psychological': 'Сэтгэл зүйн', 'Romance': 'Романтик', 'Sci-Fi': 'Шинжлэх ухааны', 'Slice of Life': 'Өдөр тутмын',
  'Sports': 'Спорт', 'Supernatural': 'Ер бусын', 'Thriller': 'Триллер',
};
const FORMAT_MN = { TV: 'ТВ цуврал', TV_SHORT: 'Богино ТВ', MOVIE: 'Кино', SPECIAL: 'Тусгай', OVA: 'OVA', ONA: 'ONA', MUSIC: 'Хөгжмийн' };
const STATUS_MN = { FINISHED: 'Дууссан', RELEASING: 'Гарч байгаа', NOT_YET_RELEASED: 'Гараагүй', CANCELLED: 'Цуцлагдсан', HIATUS: 'Түр зогссон' };
const SEASON_MN = { WINTER: 'Өвөл', SPRING: 'Хавар', SUMMER: 'Зун', FALL: 'Намар' };

const FIELDS = `id title{romaji english native} description(asHtml:false) coverImage{extraLarge large color} bannerImage
  averageScore episodes duration format status season seasonYear genres startDate{year month day}
  studios(isMain:true){nodes{name}} updatedAt`;
const LIST = `query($sort:[MediaSort],$season:MediaSeason,$year:Int,$n:Int){Page(perPage:$n){media(type:ANIME,isAdult:false,sort:$sort,season:$season,seasonYear:$year){${FIELDS}}}}`;

// ---------- data ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function gql(query, variables, attempt = 0) {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
  if (res.status === 429 && attempt < 3) { await sleep((Number(res.headers.get('Retry-After')) || 5) * 1000); return gql(query, variables, attempt + 1); }
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error('AniList: ' + (json.errors?.[0]?.message || res.status));
  return json.data;
}
function currentSeason(d = new Date()) {
  const m = d.getUTCMonth(); // 0-11
  return { season: ['WINTER', 'WINTER', 'SPRING', 'SPRING', 'SPRING', 'SUMMER', 'SUMMER', 'SUMMER', 'FALL', 'FALL', 'FALL', 'WINTER'][m], year: m === 11 ? d.getUTCFullYear() + 1 : d.getUTCFullYear() };
}
async function loadLists() {
  if (process.env.ANIMORE_FIXTURE) return JSON.parse(await readFile(process.env.ANIMORE_FIXTURE, 'utf8'));
  const { season, year } = currentSeason();
  const get = async vars => (await gql(LIST, { n: PER_LIST, ...vars })).Page.media;
  const trending = await get({ sort: ['TRENDING_DESC', 'POPULARITY_DESC'] });
  await sleep(1500);
  const seasonal = await get({ sort: ['POPULARITY_DESC'], season, year });
  await sleep(1500);
  const popular = await get({ sort: ['POPULARITY_DESC'] });
  return { season, year, trending, seasonal, popular };
}

// ---------- helpers ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const name = m => m.title.english || m.title.romaji || m.title.native || 'Anime';
const alt = m => [m.title.romaji, m.title.native].filter(t => t && t !== name(m));
function plain(desc = '') {
  return String(desc || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\(Source:[^)]*\)/gi, '')
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
}
function clip(s, n) { if (s.length <= n) return s; const c = s.slice(0, n); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 20)).trim() + '…'; }
const genres = m => (m.genres || []).map(g => GENRE_MN[g] || g);
const isoDate = d => d?.year ? [d.year, String(d.month || 1).padStart(2, '0'), String(d.day || 1).padStart(2, '0')].join('-') : null;

const CSS = `@font-face{font-family:Inter;font-weight:400;src:url(/fonts/inter-latin-400-normal.woff2) format("woff2");unicode-range:U+0000-00FF}
@font-face{font-family:Inter;font-weight:700;src:url(/fonts/inter-latin-700-normal.woff2) format("woff2");unicode-range:U+0000-00FF}
@font-face{font-family:Inter;font-weight:400;src:url(/fonts/inter-cyrillic-400-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
@font-face{font-family:Inter;font-weight:700;src:url(/fonts/inter-cyrillic-700-normal.woff2) format("woff2");unicode-range:U+0400-04FF}
:root{--bg:#141414;--card:#1e1e1e;--text:#f5f5f5;--muted:#a0a0a0;--accent:#ff3b3b;--line:#2c2c2c}
@media (prefers-color-scheme:light){:root{--bg:#fafafa;--card:#fff;--text:#141414;--muted:#5f5f66;--accent:#d90000;--line:#e4e4e8}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.6 Inter,system-ui,sans-serif}
a{color:var(--accent)}main{max-width:960px;margin:0 auto;padding:20px 20px 64px}
.top{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0 20px}
.brand{font-weight:700;font-size:20px;color:var(--text);text-decoration:none}
.btn{display:inline-block;background:var(--accent);color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px}
.hero{display:grid;grid-template-columns:220px 1fr;gap:28px;align-items:start}
@media (max-width:640px){.hero{grid-template-columns:1fr}.hero img{max-width:220px}}
.hero img{width:100%;border-radius:16px;aspect-ratio:2/3;object-fit:cover;background:var(--card)}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;margin:0 0 6px}.alt{color:var(--muted);margin:0 0 16px}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0 0 20px}dt{color:var(--muted)}dd{margin:0}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px;padding:0;list-style:none}.tags li{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:14px}
section{margin-top:36px}h2{font-size:21px;margin:0 0 12px}.syn{white-space:pre-line;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:16px;list-style:none;padding:0;margin:0}
.grid a{text-decoration:none;color:var(--text)}.grid img{width:100%;aspect-ratio:2/3;object-fit:cover;border-radius:12px;background:var(--card)}
.grid span{display:block;font-size:14px;line-height:1.3;margin-top:6px}
footer{margin-top:48px;color:var(--muted);font-size:14px}`;

function page({ title, description, path, image, jsonld, body }) {
  const url = SITE + path;
  return `<!doctype html>
<html lang="mn">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="Animore"><meta property="og:locale" content="mn_MN">
<meta property="og:url" content="${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icons/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<style>${CSS}</style>
<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
</head>
<body><main>
<header class="top"><a class="brand" href="/">Animore</a><a class="btn" href="/">Апп нээх</a></header>
${body}
<footer>Мэдээллийг <a href="https://anilist.co" rel="noopener">AniList</a>-аас авав · <a href="/anime/">Бүх аниме</a> · <a href="/privacy/">Нууцлал</a></footer>
</main></body></html>
`;
}

function card(m) {
  return `<li><a href="/anime/${m.id}/"><img src="${esc(m.coverImage?.large || m.coverImage?.extraLarge || '')}" alt="${esc(name(m))} аниме постер" loading="lazy" width="230" height="345"><span>${esc(name(m))}</span></a></li>`;
}

function animePage(m, related) {
  const n = name(m), syn = plain(m.description), g = genres(m);
  const studio = m.studios?.nodes?.[0]?.name;
  const year = m.seasonYear || m.startDate?.year;
  const facts = [
    ['Төрөл', FORMAT_MN[m.format] || m.format],
    ['Анги', m.episodes ? `${m.episodes} анги` : null],
    ['Нэг анги', m.duration ? `${m.duration} мин` : null],
    ['Төлөв', STATUS_MN[m.status]],
    ['Улирал', m.season && year ? `${year} ${SEASON_MN[m.season]}` : year],
    ['Студи', studio],
    ['Үнэлгээ', m.averageScore ? `${m.averageScore}/100` : null],
  ].filter(([, v]) => v);
  const descBits = [FORMAT_MN[m.format], year, g.slice(0, 3).join(', '), m.episodes ? `${m.episodes} анги` : null].filter(Boolean).join(' · ');
  const description = clip(`${n} аниме (${descBits}). ${syn || 'Анги, үнэлгээ, студи, товч агуулгыг Монгол хэлээр Animore-оос үзээрэй.'}`.replace(/\s+/g, ' '), 158);
  const image = m.coverImage?.extraLarge || m.coverImage?.large || `${SITE}/icons/og-image.png`;
  const jsonld = {
    '@context': 'https://schema.org', '@type': m.format === 'MOVIE' ? 'Movie' : 'TVSeries',
    name: n, alternateName: alt(m), url: `${SITE}/anime/${m.id}/`, image, genre: m.genres || [],
    ...(syn ? { description: clip(syn, 500) } : {}),
    ...(isoDate(m.startDate) ? { datePublished: isoDate(m.startDate) } : {}),
    ...(m.episodes && m.format !== 'MOVIE' ? { numberOfEpisodes: m.episodes } : {}),
    ...(studio ? { productionCompany: { '@type': 'Organization', name: studio } } : {}),
    sameAs: [`https://anilist.co/anime/${m.id}`],
  };
  const body = `<article>
<div class="hero">
<img src="${esc(image)}" alt="${esc(n)} аниме постер" width="460" height="690">
<div>
<h1>${esc(n)}</h1>
${alt(m).length ? `<p class="alt">${esc(alt(m).join(' · '))}</p>` : ''}
<dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
${g.length ? `<ul class="tags">${g.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
<a class="btn" href="/#/detail/${m.id}">Animore апп-д нээх</a>
</div>
</div>
${syn ? `<section><h2>Товч агуулга</h2><p class="syn" lang="en">${esc(syn)}</p><p><small>Монгол орчуулгыг Animore апп дотроос уншаарай.</small></p></section>` : ''}
${related.length ? `<section><h2>Бусад тренд аниме</h2><ul class="grid">${related.map(card).join('')}</ul></section>` : ''}
</article>`;
  return page({ title: `${n} — аниме мэдээлэл, анги, үнэлгээ | Animore`, description, path: `/anime/${m.id}/`, image, jsonld, body });
}

function indexPage({ season, year, trending, seasonal, popular }) {
  const sec = (id, h, list) => list.length ? `<section id="${id}"><h2>${h}</h2><ul class="grid">${list.map(card).join('')}</ul></section>` : '';
  const all = [...trending, ...seasonal, ...popular];
  const jsonld = {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Аниме жагсаалт — Animore', url: `${SITE}/anime/`, inLanguage: 'mn',
    mainEntity: { '@type': 'ItemList', itemListElement: trending.slice(0, 20).map((m, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/anime/${m.id}/`, name: name(m) })) },
  };
  const body = `<h1>Аниме жагсаалт: тренд, шинэ улирал, алдартай</h1>
<p class="alt">Одоо хамгийн их үзэгдэж буй аниме, ${year} оны ${SEASON_MN[season].toLowerCase()}ийн улирлын шинэ гаралт, бүх цаг үеийн алдартай аниме. Өдөр бүр шинэчлэгдэнэ.</p>
${sec('trend', 'Тренд аниме', trending)}
${sec('season', `${year} ${SEASON_MN[season]}: шинэ улирал`, seasonal)}
${sec('popular', 'Бүх цаг үеийн алдартай', popular)}`;
  return page({ title: `Тренд ба шинэ улирлын аниме (${year}) — Монгол хэлээр | Animore`, description: `Тренд аниме, ${year} оны шинэ улирал, бүх цаг үеийн алдартай аниме Монгол хэлээр. Анги, үнэлгээ, студи, жанр. Өдөр бүр шинэчлэгдэнэ.`, path: '/anime/', image: all[0]?.coverImage?.extraLarge || `${SITE}/icons/og-image.png`, jsonld, body });
}

// ---------- build ----------
const data = await loadLists();
const byId = new Map();
for (const m of [...data.trending, ...data.seasonal, ...data.popular]) if (m?.id && !byId.has(m.id)) byId.set(m.id, m);

const animeDir = join(ROOT, 'anime');
await mkdir(animeDir, { recursive: true });
const trendIds = data.trending.map(m => m.id);
for (const m of byId.values()) {
  const related = trendIds.filter(id => id !== m.id).slice(0, 12).map(id => byId.get(id));
  await mkdir(join(animeDir, String(m.id)), { recursive: true });
  await writeFile(join(animeDir, String(m.id), 'index.html'), animePage(m, related));
}
await writeFile(join(animeDir, 'index.html'), indexPage(data));

// Sitemap: every anime page on disk (older pages stay live, so links to them never break) + fixed pages.
const today = new Date().toISOString().slice(0, 10);
const ids = (await readdir(animeDir, { withFileTypes: true })).filter(d => d.isDirectory() && /^\d+$/.test(d.name)).map(d => d.name).sort((a, b) => a - b);
const fresh = new Set([...byId.keys()].map(String));
const urls = [
  { loc: `${SITE}/`, lastmod: today, pri: '1.0', freq: 'daily' },
  { loc: `${SITE}/anime/`, lastmod: today, pri: '0.9', freq: 'daily' },
  ...ids.map(id => ({ loc: `${SITE}/anime/${id}/`, lastmod: fresh.has(id) ? today : null, pri: '0.7', freq: 'weekly' })),
  ...(existsSync(join(ROOT, 'privacy')) ? [{ loc: `${SITE}/privacy/`, lastmod: null, pri: '0.2', freq: 'yearly' }] : []),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join('\n')}
</urlset>
`;
await writeFile(join(ROOT, 'sitemap.xml'), sitemap);
console.log(`SEO build: ${byId.size} anime pages written, ${ids.length} in sitemap.`);
