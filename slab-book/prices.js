/* Slab Book price checks on the website, using the signed-in person's own Card Hedge key (kept in the database, never on this page).
   A card is priced only once its exact Card Hedge match is known: by PSA/BGS/SGC/CGC cert, by a match with no doubt, or by picking it. */
window.slabPrices = (() => {
"use strict";
const PAR = /\b(silver|gold|orange|green|purple|red|blue|black|pink|teal|aqua|yellow|bronze|ruby|emerald|sapphire|refractor|x-?fractor|wave|shimmer|mojo|disco|holo|lava|speckle|cracked ice|hyper|neon|camo|tie.?dye|snakeskin|zebra|tiger|dragon|lazer|laser|scope|pulsar|choice|vinyl|superfractor|logoman|printing plate)\b/g;
const TEAMS = /red sox|white sox|blue jays|green bay|red wings|blue jackets|golden state|orange county|black ?hawks/gi;
const AUTO = /\bauto|autograph|signed|signature|\bsig\b|rpa/i;
const flat = s => String(s ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['.’]/g, "").replace(/[^a-z0-9/]+/g, " ").trim();
const noPar = s => String(s ?? "").replace(/\([^)]*\)/g, " ");
const nmb = s => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const run = c => (String(c.serial || "").match(/\/\s*(\d{1,5})/) || [])[1] || "";
const variant = s => { const v = flat(noPar(s)); return !v || v === "none" || v === "base" ? "base" : v; };
const isAuto = c => !!c.auto && c.auto !== "None";
const words = c => [c.set, c.brand, c.insert, c.parallel, isAuto(c) ? "autograph" : "", run(c) ? "/" + run(c) : ""].join(" ");
const about = m => [m.description, m.set, m.subset, m.variant].filter(Boolean).join(" ");
const gradeNo = c => (String(c.grade || "").match(/\d+(\.5)?/) || [""])[0];
const wait = ms => new Promise(r => setTimeout(r, ms));
const stop = (msg, code) => Object.assign(new Error(msg), { stop: true, code });

async function call(path, body) {
  for (let i = 0; ; i++) {
    const r = await window.slabCH(path, body), s = r?.status;
    if (s === 200) return r.body || {};
    if (s === 404 || s === 400 || s === 422) return {};
    if (r?.error === "no key") throw stop("Save your Card Hedge key first: More, Teams and graders, then Price data sources.", "no_key");
    if (s === 401 || s === 403) throw stop("Card Hedge didn't accept your key. Paste a current one under More, Teams and graders.", "bad_key");
    if (s === 429) { const w = +r.retry || 15; if (w > 120 || i >= 3) throw stop("Card Hedge's daily limit is used up. It resets at 7 PM Detroit time.", "limit"); await wait(w * 1000); continue; }
    if (i >= 1) throw new Error("Card Hedge didn't answer. Try again in a few minutes.");
    await wait(2000);
  }
}

const samePlayer = (c, m) => { const p = flat(c.player).split(" ").filter(w => w && !/^(jr|sr|ii|iii)$/.test(w)), t = " " + flat((m.player || "") + " " + (m.description || "")) + " "; return p.length > 0 && p.every(w => t.includes(" " + w + " ")); };
const sameNumber = (c, m) => !!nmb(c.number) && nmb(c.number) === nmb(m.number);
const years = s => (String(s || "").match(/\b(19|20)\d\d\b/g) || []);
const sameYear = (c, m) => { const mine = years(c.set).length ? years(c.set) : years(c.year), y = years(m.set).concat(years(m.description)); return y.length > 0 && mine.some(v => y.includes(v)); };
const SKIP = /^(topps|panini|leaf|upper|deck|baseball|basketball|football|hockey|soccer|the|and|of|\d{2,4}|\/\d+)$/;
const KEYW = ["chrome", "optic", "draft", "sapphire", "update", "retro", "mosaic", "select", "prizm", "autograph", "autographs", "signatures", "variation", "variations", "photo", "mega", "jumbo"];
function sameSet(c, m) {
  const t = " " + flat(about(m)) + " ", me = " " + flat(words(c)) + " ";
  return flat(noPar(c.set) + " " + (c.insert || "")).split(" ").filter(w => w && !SKIP.test(w)).every(w => t.includes(" " + w + " "))
    && KEYW.every(w => !t.includes(" " + w + " ") || me.includes(" " + w.replace(/s$/, "")));
}
const sure = (c, m) => samePlayer(c, m) && sameNumber(c, m) && sameYear(c, m) && sameSet(c, m) && variant(c.parallel) === variant(m.variant) && isAuto(c) === AUTO.test(about(m));
const closeness = (c, m) => 4 * sameNumber(c, m) + 2 * sameYear(c, m) + 2 * (variant(c.parallel) === variant(m.variant)) + sameSet(c, m) + (isAuto(c) === AUTO.test(about(m)));
const slim = m => ({ id: m.card_id, player: m.player || "", category: m.category || "", rookie: !!m.rookie, subset: m.subset || "", auto: AUTO.test(about(m)), name: String(m.description || [m.set, m.player].filter(Boolean).join(" ")).slice(0, 140), variant: m.variant || "Base", number: m.number || "", set: m.set || "", img: /^https:\/\//.test(m.image || "") ? m.image : "" });

/* → {match} when there is no doubt, {options} when a person should choose */
async function find(c, choose) {
  if (!choose && /^(PSA|BGS|SGC|CGC)$/.test(c.grader || "") && /^\d{5,}$/.test(String(c.cert || "").trim())) {
    const r = (await call("details-by-certs", { certs: [String(c.cert).trim()], grader: c.grader })).results?.[0], m = r?.card;
    if (m?.card_id && samePlayer(c, m) && (sameNumber(c, m) || (r.card_source === "gemrate_id" && !nmb(c.number)))) return { match: { ...slim(m), by: "cert" } };
  }
  const seen = {}, setw = flat(noPar(c.set)).split(" ").filter(w => !/^(baseball|basketball|football|hockey|soccer)$/.test(w)).join(" ");
  for (const q of [`${c.player} ${setw} ${c.number || ""}`, `${c.player} ${c.number || ""}`]) {
    for (const m of (await call("card-search", { search: q.replace(/\s+/g, " ").trim(), page: 1, page_size: 50 })).cards || []) if (m.card_id && samePlayer(c, m)) seen[m.card_id] = m;
    if (!choose && Object.values(seen).some(m => sure(c, m))) break;
  }
  const all = Object.values(seen), hit = all.filter(m => sure(c, m));
  if (hit.length === 1 && !choose) return { match: { ...slim(hit[0]), by: "exact" } };
  const near = all.filter(m => sameNumber(c, m));
  return { options: (near.length ? near : all).sort((a, b) => closeness(c, b) - closeness(c, a)).slice(0, 12).map(slim) };
}

/* A sale counts only if its title doesn't name another version */
function keep(title, ctx) {
  const s = String(title || "").replace(TEAMS, " ").toLowerCase().replace(/\s-\s[^-]*$/, "");
  if (!s) return true;
  if (/\blot\b|reprint|\brp\b|custom|facsimile/.test(s)) return false;
  for (const w of s.match(PAR) || []) if (!ctx.includes(w)) return false;
  const runs = t => (t.replace(/\b(psa|bgs|sgc|cgc)\b[a-z\s-]*[\d.]+\s?\/\s?[\d.]+/g, " ").match(/\/\s?(\d{1,4})\b/g) || []).map(x => x.replace(/\D/g, ""));
  const a = runs(ctx), b = runs(s);
  if (b.length && !(a.length && a.includes(b[0]))) return false;
  return AUTO.test(s) === AUTO.test(ctx);
}
const saleUrl = u => { const id = (String(u || "").match(/ebay\.com\/itm\/(?:[^/?]+\/)?(\d{9,})/) || [])[1]; return id ? { url: "https://www.ebay.com/itm/" + id } : {}; };
async function sales(c, m, grade) {
  const ctx = (words(c) + " " + m.name + " " + m.set + " " + m.variant).replace(TEAMS, " ").toLowerCase(), n = (grade.match(/[\d.]+$/) || [""])[0];
  const label = grade === "Raw" ? "Ungraded" : n === "10" ? grade : "Grade " + n;
  const r = await call("comps", { card_id: m.id, grade, count: 50, include_raw_prices: true });
  return (r.raw_prices || []).filter(s => +s.price > 0 && s.sale_date && keep(s.title, ctx))
    .map(s => ({ date: String(s.sale_date).slice(0, 10), grade: label, price: Math.round(+s.price * 100) / 100, title: String(s.title || "").slice(0, 60), source: s.price_source || "Card Hedge", via: "cardhedge", ...saleUrl(s.sale_url) }));
}
function merge(old, fresh) {
  const seen = new Set(), out = [];
  for (const s of [...fresh, ...(old || [])]) { const k = s.date + "|" + s.grade + "|" + s.price; if (!seen.has(k)) { seen.add(k); out.push(s); } }
  return out.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 400);
}

/* Prices one card in place. Returns "ok", "none" or "pick". */
async function price(c) {
  const g = { ...(c.guide || {}), lastTry: Date.now(), lastError: "" };
  if (!c.ch?.id && c.chNone) { g.lastError = "No match on Card Hedge"; c.guide = g; return "none"; }
  if (!c.ch?.id) {
    const f = await find(c);
    if (f.match) { c.ch = f.match; delete c.chOptions; }
    else { c.chOptions = f.options; g.lastError = f.options.length ? "Pick the matching card below to get prices" : "Card Hedge doesn't list this card"; c.guide = g; return f.options.length ? "pick" : "none"; }
  }
  const own = c.grader && gradeNo(c) ? c.grader + " " + gradeNo(c) : "Raw", want = own === "Raw" ? ["Raw", "PSA 10", "PSA 9"] : [own];
  let fresh = [], mine = 0;
  for (const w of want) { const s = await sales(c, c.ch, w); if (w === own) mine = s.length; fresh = fresh.concat(s); }
  g.history = merge(g.history?.length ? g.history : g.sales, fresh);
  if (mine) { g.value = null; }
  g.sales = g.history.filter(s => own === "Raw" ? s.grade === "Ungraded" : s.grade.includes(gradeNo(c))).slice(0, 12);
  if (fresh.length) { g.source = "Card Hedge"; g.sources = ["Card Hedge"]; }
  g.updatedAt = Date.now(); if (!mine) g.lastError = "Card Hedge has no recent sales of this exact version";
  c.guide = g; return mine ? "ok" : "none";
}
/* Names a card from its front photo: a slab by its label, a raw card by its picture.
   → {card, cert, sure, options}; card is null when Card Hedge isn't confident */
async function identify(front) {
  const [slab, raw] = await Promise.all([window.slabCHPhoto("details-by-cert-ocr", front), window.slabCHPhoto("image-match", front)]);
  for (const r of [slab, raw]) {
    if (r.error === "no key") throw stop("Save your Card Hedge key first: More, Teams and graders, then Price data sources.", "no_key");
    if (r.status === 401) throw stop("Card Hedge didn't accept your key. Paste a current one under More, Teams and graders.", "bad_key");
  }
  const b = raw.status === 200 ? raw.body || {} : {}, options = (b.candidates || []).filter(m => m?.card_id).map(slim), cert = slab.status === 200 && slab.body?.cert_info?.cert ? slab.body.cert_info : null;
  if (cert && slab.body.card?.card_id) return { card: slim(slab.body.card), cert, sure: slab.body.card_source !== "card_match" || +slab.body.match_confidence >= .9, options };
  const best = b.best_match?.card_id ? b.best_match : null;
  if (!best && !options.length && !cert) {
    if (slab.status === 429 || raw.status === 429) throw stop("Card Hedge's daily limit is used up. It resets at 7 PM Detroit time. You can still fill in the details by hand.", "limit");
    if (!raw.status || raw.status >= 500) throw new Error("Card Hedge didn't answer. Try again in a minute.");
  }
  const ok = best && +best.confidence >= .8;
  return { card: ok ? slim(best) : null, cert, sure: ok && +best.confidence >= .9, options: best && !options.some(o => o.id === best.card_id) ? [slim(best), ...options] : options };
}
/* Card Hedge's set name, e.g. "2023-24 Panini Prizm Basketball" → year, brand and set the way Slab Book files them */
function fields(m) {
  const s = String(m.set || ""), year = (s.match(/\b(?:19|20)\d\d(?:-\d\d)?\b/) || [""])[0];
  const set = s.replace(year, " ").replace(/\b(baseball|basketball|football|hockey|soccer|wnba)\b/gi, " ").replace(/\s+/g, " ").trim();
  const brand = (set.match(/\b(Topps|Bowman|Panini|Upper Deck|Donruss|Leaf|Fleer|Score|Onit|O-Pee-Chee)\b/i) || [""])[0];
  return { player: m.player, year, brand, set, number: m.number, insert: m.subset, parallel: m.variant || "Base", rookie: m.rookie, auto: m.auto, category: m.category };
}
return { price, find, identify, fields, slim, _test: { find, keep, sure, merge } };
})();
