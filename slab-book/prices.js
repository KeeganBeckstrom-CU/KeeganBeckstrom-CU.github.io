/* Slab Book price checks on the website, using the signed-in person's own Card Hedge key (kept in the database, never on this page).
   A card is priced only once its exact Card Hedge match is known: by PSA/BGS/SGC/CGC cert, by its saved details, by its front photo, or by picking it when those two disagree. */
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

/* "Aqua Refractor", "Aqua Foil" and "Aqua" are the same version under different names */
const core = v => { const f = variant(v); if (f === "base") return f; const w = f.split(" ").filter(x => !/^(refractors?|foil|prizms?|finite|parallel)$/.test(x)); return (w.length ? w : f.split(" ")).sort().join(" "); };
const COLOR = /^(silver|gold|orange|green|purple|red|blue|black|pink|teal|aqua|yellow|bronze|ruby|emerald|sapphire|fuchsia|magenta|white|copper|platinum|amethyst|jade)$/;
const one = w => w.replace(/s$/, "");
const digits = s => (nmb(s).match(/\d+$/) || [""])[0];
const autoOk = (c, m) => isAuto(c) === AUTO.test(about(m));
/* same set by name; the insert name is left out because sites word it differently and the card number already covers it */
function setOk(c, m) {
  const t = " " + flat(about(m)).split(" ").map(one).join(" ") + " ", me = " " + flat(words(c)).split(" ").map(one).join(" ") + " ";
  return flat(noPar(c.set)).split(" ").filter(w => w && !SKIP.test(w) && !/^(autographs?|signatures?)$/.test(w)).every(w => t.includes(" " + one(w) + " "))
    && KEYW.every(w => /^(autograph|signature)/.test(w) || !t.includes(" " + one(w) + " ") || me.includes(" " + one(w) + " "));
}
/* the one card in the list that fits, or null */
function only(c, list) {
  let l = list.filter(m => core(m.variant) === core(c.parallel));
  const steps = [m => variant(m.variant) === variant(c.parallel), m => { const a = flat(c.insert).split(" ").map(one), b = flat(m.subset).split(" ").map(one).filter(w => w && !SKIP.test(w)); return flat(c.insert) ? b.some(w => a.includes(w)) : /^(base set)?$/.test(flat(m.subset)); }];
  for (const f of steps) { if (l.length < 2) break; const k = l.filter(f); if (k.length) l = k; }
  return l.length === 1 ? l[0] : null;
}
/* does the version the photo found fit what's saved on the card? */
function fits(c, m) {
  if (digits(c.number) && digits(m.number) !== digits(c.number)) return false;
  if (core(m.variant) === core(c.parallel)) return true;
  const mine = " " + flat(c.set + " " + (c.insert || "")) + " ";
  return core(c.parallel) === "base" && /\d/.test(m.variant || "") && flat(m.variant).split(" ").filter(w => w !== "variation").every(w => mine.includes(" " + w + " "));
}
async function look(c) {
  const u = c.frontAsset && window.slabPhoto ? window.slabPhoto(c.frontAsset) : ""; if (!u) return {};
  try {
    const r = await window.slabCHPhoto("image-match", await (await fetch(u)).blob()), b = r.status === 200 ? r.body || {} : {}, ok = m => m?.card_id && samePlayer(c, m) && sameYear(c, m) && (autoOk(c, m) || !AUTO.test(about(m)) && sameNumber(c, m));
    return { best: ok(b.best_match) && +b.best_match.confidence >= .8 ? b.best_match : null, close: (b.candidates || []).filter(m => ok(m) && parseFloat(m.similarity ?? 0) >= 80) };
  } catch { return {}; }
}
/* Card Hedge has no picture of many versions, so borrow one from a sale of that version */
async function pictures(list) {
  await Promise.all(list.filter(m => !m.img).map(async m => { try { const r = await call("comps", { card_id: m.id, grade: "Raw", count: 5, include_raw_prices: true }), s = (r.raw_prices || []).find(x => /^https:\/\/i\.ebayimg\.com\//.test(x.image || "")); if (s) { m.img = s.image; m.sold = true; } } catch (e) { if (e.stop) throw e; } }));
  return list;
}

/* → {match} when details and photo settle it, {options} when a person should choose. choose: the person asked to see every version */
async function find(c, choose) {
  if (!choose && /^(PSA|BGS|SGC|CGC)$/.test(c.grader || "") && /^\d{5,}$/.test(String(c.cert || "").trim())) {
    const r = (await call("details-by-certs", { certs: [String(c.cert).trim()], grader: c.grader })).results?.[0], m = r?.card;
    if (m?.card_id && samePlayer(c, m) && (sameNumber(c, m) || (r.card_source === "gemrate_id" && !nmb(c.number)))) return { match: { ...slim(m), by: "cert" } };
  }
  const seen = {}, setw = flat(noPar(c.set)).split(" ").filter(w => !/^(baseball|basketball|football|hockey|soccer)$/.test(w)).join(" ");
  for (const q of [`${c.player} ${setw} ${c.number || ""}`, `${c.player} ${c.number || ""}`, core(c.parallel) === "base" ? "" : `${c.player} ${setw} ${c.number || ""} ${noPar(c.parallel)}`]) {
    if (!q) continue;
    for (const m of (await call("card-search", { search: q.replace(/\s+/g, " ").trim(), page: 1, page_size: 50 })).cards || []) if (m.card_id && samePlayer(c, m)) seen[m.card_id] = m;
    if (!choose && Object.values(seen).some(m => sure(c, m))) break;
  }
  const all = Object.values(seen), byClose = (a, b) => closeness(c, b) - closeness(c, a);
  if (choose) { const near = all.filter(m => sameNumber(c, m)); return { options: await pictures((near.length ? near : all).sort(byClose).slice(0, 12).map(slim)) }; }
  const hit = all.filter(m => sure(c, m));
  if (hit.length === 1) return { match: { ...slim(hit[0]), by: "exact" } };
  const D = all.filter(m => sameNumber(c, m) && sameYear(c, m) && setOk(c, m) && autoOk(c, m)), d = only(c, D), p = await look(c);
  if (p.best && fits(c, p.best)) return { match: { ...slim(p.best), by: "photo" } };
  if (d && (!p.best || p.best.card_id === d.card_id)) return { match: { ...slim(d), by: "details" } };
  /* only versions that could be this card: the ones the photo looks like, and the ones sharing its color */
  const mine = core(c.parallel).split(" "), col = mine.filter(w => COLOR.test(w)), key = col.length ? col : mine, o = {};
  for (const m of [p.best, d, ...(p.close || []).filter(m => sameNumber(c, m)), ...D.filter(m => core(m.variant).split(" ").some(w => key.includes(w))).sort(byClose)]) if (m && !o[m.card_id]) o[m.card_id] = seen[m.card_id] || m;
  return { options: await pictures(Object.values(o).slice(0, 6).map(slim)) };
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
    else { c.chOptions = f.options; c.chV = 2; g.lastError = f.options.length ? "Pick the matching card below to get prices" : "Card Hedge doesn't have this version" + (variant(c.parallel) === "base" ? "" : ": " + noPar(c.parallel).trim()); c.guide = g; return f.options.length ? "pick" : "none"; }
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
return { price, find, identify, fields, slim, _test: { find, keep, sure, merge, core, only, fits, setOk } };
})();
