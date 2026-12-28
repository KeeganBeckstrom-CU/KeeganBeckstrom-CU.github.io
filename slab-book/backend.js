/* Slab Book on the web: sign-in, saved cards and photos through Supabase.
   It gives the page the same db / user / assets calls it has inside Claude, so the app code stays the same.
   The two values in config.js are meant to be public; what each person can read is enforced by setup.sql. */

(() => {
"use strict";
const RESET = /type=recovery/.test(location.hash);
const CFG = window.SLAB_CONFIG || {}, BUCKET = "slab-photos", WEEK = 7 * 86400;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } };
const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let sb = null, me = null, role = null, view = "mine", ready;
const signedIn = new Promise(r => ready = r);

/* An invite link looks like .../slab-book/#join=CODE */
const inv = /^#join=([\w-]{8,64})$/.exec(location.hash);
if (inv) { put("slabbook.join", inv[1]); history.replaceState(null, "", location.pathname); }

/* Card Desk opens .../slab-book/#deskkey=KEY once, so cards bought there can be added here. The key is saved with this account's settings. */
const desk = /^#deskkey=([0-9a-f]{64})$/.exec(location.hash);
if (desk) { put("slabbook.deskkey", desk[1]); history.replaceState(null, "", location.pathname); }

/* ---------- Photos: private files opened with links that expire ---------- */
let links = {};
window.slabPhoto = id => links[id]?.u || "";
window.slabOwner = () => role === "owner" && view === "mine";
async function signPhotos(ids) {
  const now = Date.now(), need = [...new Set(ids)].filter(id => id && id.includes("/") && !(links[id]?.t > now + 864e5));
  for (let i = 0; i < need.length; i += 100) {
    const { data } = await sb.storage.from(BUCKET).createSignedUrls(need.slice(i, i + 100), WEEK);
    for (const d of data || []) if (d.signedUrl) links[d.path] = { u: d.signedUrl, t: now + WEEK * 1000 };
  }
  if (need.length) put("slabbook.links." + me.id, links);
}
const PHOTO_KEYS = ["frontAsset", "backAsset", "displayAsset", "logoAsset"];
const photosOf = d => PHOTO_KEYS.map(k => d?.[k]).filter(Boolean);
const dropPhotos = async ids => { const mine = ids.filter(p => p.startsWith(me.id + "/")); if (mine.length) await sb.storage.from(BUCKET).remove(mine).catch(() => {}); };

/* ---------- Database ---------- */
const listeners = {}, cache = {};
const docSnap = (id, data) => ({ id, exists: data !== undefined, data: () => data === undefined ? undefined : JSON.parse(JSON.stringify(data)) });
async function load(coll) {
  let rows, error;
  if (view === "shared" && coll === "cards") {
    ({ data: rows, error } = await sb.rpc("slab_shared_cards"));
    rows = (rows || []).map(r => ({ id: r.id, data: { ...r.data, shared: true } }));
  } else ({ data: rows, error } = await sb.from("slab_docs").select("id,data").eq("owner", me.id).eq("coll", coll).order("id"));
  if (error) throw error;
  const o = Object.fromEntries(rows.map(r => [r.id, r.data]));
  if (coll === "settings") { delete o.cardhedge; const k = await sb.rpc("slab_key_on"); if (k.data) o.cardhedge = { key: "saved" }; delete o.claude; const a = await sb.rpc("slab_ai_on"); if (a.data) o.claude = { key: "saved" }; }
  await signPhotos(Object.values(o).flatMap(photosOf));
  return o;
}
function tell(coll) {
  const o = cache[coll] || {}, docs = Object.entries(o).map(([k, v]) => docSnap(k, v));
  for (const l of listeners[coll] || []) l.id ? l.cb(docSnap(l.id, o[l.id])) : l.cb({ docs, size: docs.length });
}
async function refresh(coll, first) {
  const o = await load(coll), changed = JSON.stringify(o) !== JSON.stringify(cache[coll]);
  cache[coll] = o; if (changed || first) tell(coll);
}
const starting = {};
function listen(coll, id, cb, onErr) {
  const l = { id, cb }; (listeners[coll] ||= []).push(l);
  (starting[coll] ||= load(coll).then(o => { cache[coll] = o; })).then(() => {
    const o = cache[coll]; id ? cb(docSnap(id, o[id])) : cb({ docs: Object.entries(o).map(([k, v]) => docSnap(k, v)), size: Object.keys(o).length });
  }).catch(e => { delete starting[coll]; onErr?.(e); }).finally(() => { if (coll === "cards") openGate(); });
  return () => { listeners[coll] = listeners[coll].filter(x => x !== l); };
}
function guard(coll) { if (view === "shared" && coll === "cards") throw Object.assign(new Error("view only"), { code: "read_only" }); }
async function setDoc(coll, id, data) {
  guard(coll); data = JSON.parse(JSON.stringify(data));
  if (coll === "settings" && KEYS[id]) { await saveKey(id, data.key); return; }
  const { error } = await sb.from("slab_docs").upsert({ owner: me.id, coll, id, data, updated_at: new Date().toISOString() });
  if (error) throw error;
  const old = cache[coll]?.[id], keep = new Set(photosOf(data));
  (cache[coll] ||= {})[id] = data; await signPhotos(photosOf(data)); tell(coll);
  await dropPhotos(photosOf(old).filter(p => !keep.has(p)));
}
async function delDoc(coll, id) {
  guard(coll);
  if (coll === "settings" && KEYS[id]) { await saveKey(id, null); return; }
  const { error } = await sb.from("slab_docs").delete().eq("owner", me.id).eq("coll", coll).eq("id", id);
  if (error) throw error;
  const old = cache[coll]?.[id]; if (cache[coll]) delete cache[coll][id]; tell(coll); await dropPhotos(photosOf(old));
}
/* Keys go straight to the database, which never gives them back; the page only learns whether one is saved */
const KEYS = { cardhedge: "slab_key_save", claude: "slab_ai_save" };
async function saveKey(id, k) {
  const { data, error } = await sb.rpc(KEYS[id], { p_key: k }); if (error) throw error;
  cache.settings ||= {}; if (data) cache.settings[id] = { key: "saved" }; else delete cache.settings[id]; tell("settings");
}
window.slabCH = async (path, body) => { const { data, error } = await sb.rpc("slab_ch", { p_path: path, p_body: body }); return error ? { status: 0, error: error.message } : data; };
/* Reads a card from its photos with the signed-in person's own Claude API key */
async function photo64(blob) {
  const i = await createImageBitmap(blob), k = Math.min(1, 1600 / Math.max(i.width, i.height)), c = document.createElement("canvas");
  c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", .88).split(",")[1];
}
/* One photo lookup at Card Hedge → {status, body} */
window.slabCHPhoto = async (path, blob) => {
  const { data: job, error } = await sb.rpc("slab_ch_photo", { p_path: path, p_image: await photo64(blob) });
  if (error || job == null) return { status: 0, error: error?.message || "no key" };
  for (const t0 = Date.now(); Date.now() - t0 < 65000;) {
    await new Promise(r => setTimeout(r, 1200));
    const { data: r, error: e } = await sb.rpc("slab_ch_answer", { p_id: job });
    if (!e && r) return r;
  }
  return { status: 0, error: "slow" };
};
const sample = {
  limits: async () => ({ images: true }),
  json: async (prompt, { images = [] } = {}) => {
    const fail = (code, m) => { throw Object.assign(new Error(m || code), { code }); };
    const { data: job, error } = await sb.rpc("slab_ai_read", { p_prompt: prompt, p_images: await Promise.all(images.slice(0, 2).map(photo64)) });
    if (error) fail(/day limit/.test(error.message) ? "rate_limited" : "failed", error.message);
    if (job == null) fail("no_key");
    for (const t0 = Date.now(); Date.now() - t0 < 110000;) {
      await new Promise(r => setTimeout(r, 1500));
      const { data: r, error: e } = await sb.rpc("slab_ai_result", { p_id: job });
      if (e || !r) continue;
      if (r.status === 200) { const m = /\{[\s\S]*\}/.exec(r.text || ""); try { return JSON.parse(m[0]); } catch { fail("invalid_json"); } }
      if (r.status === 401 || r.status === 403) fail("bad_key");
      if (/credit balance|billing/i.test(r.error || "")) fail("no_credit");
      if (r.status === 429 || r.status === 529) fail("rate_limited");
      fail(/image/i.test(r.error || "") ? "image_rejected" : "failed", r.error);
    }
    fail("failed");
  }
};
const collection = coll => ({
  doc: id => ({ set: d => setDoc(coll, id, d), delete: () => delDoc(coll, id), onSnapshot: (cb, err) => listen(coll, id, cb, err) }),
  onSnapshot: (cb, err) => listen(coll, null, cb, err)
});

async function upload(blob, path) {
  path ||= me.id + "/" + crypto.randomUUID() + (blob.type === "image/png" ? ".png" : ".jpg");
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true, cacheControl: "31536000" });
  if (error) throw error;
  await signPhotos([path]); return { id: path, url: window.slabPhoto(path) };
}

/* Other devices' changes: look again when you come back to the page, and once a minute while it's open */
let lastLook = Date.now();
async function lookAgain() {
  if (!me || document.hidden || Date.now() - lastLook < 15000) return; lastLook = Date.now();
  for (const c of Object.keys(cache)) await refresh(c).catch(() => {});
}
addEventListener("focus", lookAgain); document.addEventListener("visibilitychange", lookAgain); setInterval(lookAgain, 60000);

window.claude = { use: name => signedIn.then(() => ({
  db: { doc: () => ({ collection }) },
  user: { id: async () => me.id, isOwner: async () => role === "owner" },
  assets: { upload: b => upload(b) },
  sample
})[name] || null) };

/* ---------- Sign-in screen ---------- */
const gate = document.createElement("div"); gate.id = "gate";
document.body.prepend(gate);
function openGate() { gate.remove(); document.documentElement.classList.remove("locked"); }
const card = inner => { gate.innerHTML = `<div class="gbox"><div class="gbrand"><img src="icon-180.png" alt="" width="64" height="64"><b>Slab Book</b></div>${inner}</div>`; };
const say = (m, bad) => { const e = $("#gmsg"); if (e) { e.textContent = m; e.className = "status" + (bad ? " err" : ""); } };
const plain = e => {
  const m = String(e?.message || e);
  return /invalid login/i.test(m) ? "That email and password don't match."
    : /not confirmed/i.test(m) ? "Open the confirmation email first, then sign in."
    : /already registered/i.test(m) ? "That email already has an account. Sign in instead."
    : /password/i.test(m) ? m
    : /rate limit/i.test(m) ? "Too many tries. Wait a few minutes and try again."
    : /bad code/i.test(m) ? "That invite was already used or canceled. Ask Keegan for a new one."
    : "Couldn't reach Slab Book. Check your connection and try again.";
};
function showLogin(create) {
  const invited = !!get("slabbook.join"); create = create ?? invited;
  card(`<h1>${create ? "Create your account" : "Sign in"}</h1>
    <p>${create ? "You're invited. Pick an email and a password to get started." : "Slab Book is private. You need an invite from Keegan to get in."}</p>
    <form id="gform"><label class="f">Email<input id="gemail" type="email" autocomplete="email" required></label>
    <label class="f">Password<input id="gpass" type="password" minlength="8" autocomplete="${create ? "new-password" : "current-password"}" required></label>
    <button class="primary" id="ggo">${create ? "Create account" : "Sign in"}</button><div class="status" id="gmsg" role="status"></div></form>
    <div class="glinks">${create ? `<button type="button" class="linkbtn" id="gswap">I already have an account</button>` : `${invited ? `<button type="button" class="linkbtn" id="gswap">Create an account</button>` : ""}<button type="button" class="linkbtn" id="gforgot">Forgot password</button>`}</div>`);
  if ($("#gswap")) $("#gswap").onclick = () => showLogin(!create);
  if ($("#gforgot")) $("#gforgot").onclick = async () => {
    const email = $("#gemail").value.trim(); if (!email) return say("Type your email first.", true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    say(error ? plain(error) : "If that email has an account, a reset link is on its way.", !!error);
  };
  $("#gform").onsubmit = async e => {
    e.preventDefault(); const b = $("#ggo"); b.disabled = true; say(create ? "Creating your account…" : "Signing in…");
    const cred = { email: $("#gemail").value.trim(), password: $("#gpass").value };
    try {
      const { data, error } = create ? await sb.auth.signUp({ ...cred, options: { emailRedirectTo: location.origin + location.pathname } }) : await sb.auth.signInWithPassword(cred);
      if (error) throw error;
      if (!data.session) { say("Check your email for a confirmation link, then come back and sign in."); b.disabled = false; return; }
      await enter(data.session.user);
    } catch (err) { say(plain(err), true); b.disabled = false; }
  };
}
function showNewPassword() {
  card(`<h1>New password</h1><p>Pick a new password for your account.</p><form id="gform"><label class="f">New password<input id="gpass" type="password" minlength="8" autocomplete="new-password" required></label><button class="primary">Save password</button><div class="status" id="gmsg" role="status"></div></form>`);
  $("#gform").onsubmit = async e => { e.preventDefault(); const { data, error } = await sb.auth.updateUser({ password: $("#gpass").value }); if (error) return say(plain(error), true); await enter(data.user).catch(x => say(plain(x), true)); };
}
async function enter(user) {
  let r = await sb.rpc("slab_role"); if (r.error) throw r.error;
  const code = get("slabbook.join");
  if (!r.data && code) { r = await sb.rpc("slab_join", { p_code: code }); if (r.error) { if (/bad code/.test(r.error.message)) put("slabbook.join", null); else throw r.error; } }
  if (!r.data) {
    card(`<h1>No access yet</h1><p>You're signed in as ${esc(user.email)}, but this account isn't on the list. Ask Keegan for an invite link and open it on this device.</p><button id="gout">Sign out</button>`);
    $("#gout").onclick = signOut; return;
  }
  put("slabbook.join", null);
  me = user; role = r.data; links = get("slabbook.links." + me.id, {});
  view = role === "friend" && get("slabbook.view", "shared") === "shared" ? "shared" : "mine";
  document.documentElement.classList.toggle("shared", view === "shared");
  card(`<p>Opening your cards…</p>`);
  const dk = get("slabbook.deskkey"); if (dk) { try { await setDoc("settings", "carddesk", { key: dk, at: Date.now() }); put("slabbook.deskkey", null); window.slabDeskNew = true; } catch {} }
  accountButton(); ready();
}
async function signOut() { if (me) put("slabbook.links." + me.id, null); await sb.auth.signOut({ scope: "local" }); location.reload(); }

/* ---------- Account panel ---------- */
function accountButton() {
  const b = document.createElement("button"); b.id = "acctBtn"; b.type = "button"; b.textContent = "Account"; b.onclick = openAccount;
  $("header.top .brand").after(b);
  if (role === "friend") {
    const n = document.createElement("div"); n.className = "banner viewing";
    n.innerHTML = view === "shared" ? `<span><b>You're looking at Keegan's cards.</b></span><button type="button">Go to my own cards</button>` : `<span><b>These are your own cards.</b> Only you can see them.</span><button type="button">See Keegan's cards</button>`;
    n.querySelector("button").onclick = () => { put("slabbook.view", view === "shared" ? "mine" : "shared"); location.hash = "#collection"; location.reload(); };
    $("main").prepend(n);
  }
}
async function openAccount() {
  document.querySelector("#acct")?.remove();
  const d = document.createElement("dialog"); d.id = "acct"; document.body.append(d);
  d.innerHTML = `<div class="row" style="justify-content:space-between"><h3>Account</h3><button type="button" id="aClose">Close</button></div>
    <p class="muted">Signed in as ${esc(me.email)}</p>
    ${role === "owner" ? `<section><h4>People who can see your cards</h4><div id="aPeople" class="muted">Loading…</div>
      <form id="aInvite" class="row"><input id="aName" placeholder="Friend's name" aria-label="Friend's name" maxlength="60" required><button class="primary">Make invite link</button></form><div id="aLink"></div>
      <p class="muted small">Friends see your cards, photos and sold prices. They never see what you paid, sale details, or notes.</p></section>` : ""}
    <section><h4>Backup</h4><p class="muted small">Saves one file with your cards, photos, prices, matches and logos. API keys are left out. It includes what you paid, so keep it to yourself.</p>
      <p class="small" id="aLast"></p><div class="row"><button type="button" class="primary" id="aBack">Make a backup</button><button type="button" id="aSave" hidden>Save the file</button></div><div class="status" id="aBMsg" role="status"></div></section>
    <section><h4>Restore or bring cards over</h4><p class="muted small">Pick a backup file, or a copy saved from the Claude version (Teams &amp; graders, Save a copy). Missing cards come back and newer prices are added. Newer edits here are kept, and nothing is doubled.</p>
      <label class="btn">Choose file<input type="file" id="aFile" accept=".json,application/json" hidden></label><div class="status" id="aMsg" role="status"></div></section>
    <section><button type="button" id="aOut">Sign out</button></section>`;
  d.showModal();
  $("#aClose").onclick = () => d.close(); $("#aOut").onclick = signOut;
  $("#aFile").onchange = async e => { const f = e.target.files[0]; if (!f) return; const m = $("#aMsg"); m.className = "status"; e.target.disabled = true;
    try { m.textContent = "Reading the file…"; m.textContent = await importFile(f, t => m.textContent = t); } catch (x) { m.className = "status err"; m.textContent = x?.friendly || "Stopped partway. Nothing is lost: pick the same file again to finish."; }
    e.target.disabled = false; e.target.value = ""; };
  backupPanel();
  if (role !== "owner") return;
  const people = async () => {
    const { data, error } = await sb.rpc("slab_people"), box = $("#aPeople"); if (!box) return;
    if (error) { box.textContent = "Couldn't load the list."; return; }
    box.innerHTML = data.length ? data.map(p => `<div class="prow"><span>${esc(p.name || "Friend")}${p.kind === "invite" ? ` <small>invite not used yet</small>` : ""}</span><button type="button" class="linkbtn" data-k="${esc(p.kind)}" data-r="${esc(p.ref)}">${p.kind === "invite" ? "Cancel invite" : "Remove"}</button></div>`).join("") : "Nobody yet.";
    box.querySelectorAll("button").forEach(b => b.onclick = async () => {
      if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Tap again to confirm"; return; }
      await sb.rpc("slab_remove", { p_kind: b.dataset.k, p_ref: b.dataset.r }); people();
    });
  };
  people();
  $("#aInvite").onsubmit = async e => {
    e.preventDefault(); const { data, error } = await sb.rpc("slab_invite", { p_name: $("#aName").value.trim() }), box = $("#aLink");
    if (error) { box.textContent = "Couldn't make a link. Try again."; return; }
    const url = location.origin + location.pathname + "#join=" + data;
    box.innerHTML = `<div class="copybox">${esc(url)}</div><div class="row"><button type="button" id="aCopy">Copy link</button><span class="muted small">Works once. Send it only to ${esc($("#aName").value.trim())}.</span></div>`;
    $("#aCopy").onclick = async () => { try { await navigator.clipboard.writeText(url); $("#aCopy").textContent = "Copied"; } catch { $("#aCopy").textContent = "Press and hold the link to copy"; } };
    $("#aName").value = ""; people();
  };
}

/* ---------- Backup: the same file format the importer reads ---------- */
async function ownDocs(coll) {
  const { data, error } = await sb.from("slab_docs").select("id,data").eq("owner", me.id).eq("coll", coll); if (error) throw error;
  return data;
}
async function makeBackup(step) {
  const [cards, teams, graders] = await Promise.all(["cards", "teams", "graders"].map(ownDocs)), name = id => "b" + id.split("/").pop().replace(/\W/g, ""), ids = {};
  const pack = d => { const o = { ...d }; for (const k of PHOTO_KEYS) if (o[k]) { ids[name(o[k])] = o[k]; o[k] = name(o[k]); } return o; };
  const out = { app: "slab-book", v: 1, savedAt: Date.now(), cards: cards.map(r => ({ ...pack(r.data), id: r.id })), teams: Object.fromEntries(teams.map(r => [r.id, pack(r.data)])), graders: Object.fromEntries(graders.map(r => [r.id, pack(r.data)])) };
  const todo = Object.keys(ids), total = todo.length, parts = [JSON.stringify(out).slice(0, -1) + ',"photos":{']; let n = 0, missed = 0, first = true;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let k; (k = todo.shift());) {
    let url = "";
    for (let i = 0; i < 2 && !url; i++) { const { data } = await sb.storage.from(BUCKET).download(ids[k]); if (data) url = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(data); }); }
    if (url) { parts.push((first ? "" : ",") + JSON.stringify(k) + ":" + JSON.stringify(url)); first = false; } else missed++;
    step(`Gathering photos… ${++n} of ${total}`);
  } }));
  parts.push("}}");
  return { file: new File(parts, `slab-book-backup-${new Date().toLocaleDateString("sv")}.json`, { type: "application/json" }), cards: cards.length, photos: total - missed, missed };
}
async function backupPanel() {
  const last = async () => {
    const { data } = await sb.from("slab_docs").select("id,data").eq("owner", me.id).eq("coll", "settings").eq("id", "backup"), at = data?.[0]?.data?.at, el = $("#aLast"); if (!el) return;
    const n = at ? (await ownDocs("cards")).filter(r => (r.data.updatedAt || 0) > at).length : 0;
    el.textContent = at ? `Last backup: ${new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}. ${n ? n + (n === 1 ? " card" : " cards") + " added or edited since." : "No cards changed since."}` : "No backup made yet.";
  };
  last().catch(() => {});
  let b = null; const go = $("#aBack"), sv = $("#aSave"), msg = $("#aBMsg"), phone = matchMedia("(pointer:coarse)").matches;
  const done = async () => { msg.textContent = "Backup saved" + (b.missed ? `, but ${b.missed} photo${b.missed === 1 ? "" : "s"} couldn't be read. Try again later.` : "."); await setDoc("settings", "backup", { at: b.at }).catch(() => {}); last().catch(() => {}); };
  const save = async () => {
    if (phone && navigator.canShare?.({ files: [b.file] })) { try { await navigator.share({ files: [b.file] }); } catch (e) { if (e?.name === "AbortError") return; link(); } } else link();
    done();
  };
  const link = () => { const a = document.createElement("a"), u = URL.createObjectURL(b.file); a.href = u; a.download = b.file.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  sv.onclick = save;
  go.onclick = async () => {
    go.disabled = true; sv.hidden = true; msg.className = "status"; msg.textContent = "Getting ready…"; const at = Date.now();
    try {
      b = { ...await makeBackup(t => msg.textContent = t), at };
      if (!b.cards) { msg.textContent = "There are no cards of your own to back up yet."; return; }
      msg.textContent = `Ready: ${b.cards} card${b.cards === 1 ? "" : "s"} and ${b.photos} photos, ${Math.max(1, Math.round(b.file.size / 1048576))} MB.`; sv.hidden = false;
      if (phone) msg.textContent += " Tap Save the file, then Save to Files."; else await save();
    } catch { msg.className = "status err"; msg.textContent = "Couldn't make the backup. Check your connection and try again."; }
    finally { go.disabled = false; }
  };
}

/* ---------- Import a backup, or a copy saved from the Claude version ---------- */
async function importFile(file, step) {
  let f; try { f = JSON.parse(await file.text()); } catch { throw { friendly: "That file isn't a Slab Book copy." }; }
  if (f?.app !== "slab-book" || !Array.isArray(f.cards)) throw { friendly: "That file isn't a Slab Book copy." };
  const mine = {}; for (const c of ["cards", "teams", "graders"]) {
    const { data, error } = await sb.from("slab_docs").select("id,data").eq("owner", me.id).eq("coll", c); if (error) throw error;
    mine[c] = Object.fromEntries(data.map(r => [r.id, r.data]));
  }
  const jobs = [], done = {};
  const plan = (coll, id, d) => {
    const old = mine[coll][id]; let out = d;
    if (old && coll === "cards") {
      const a = old.updatedAt || 0, z = d.updatedAt || 0, p = photosOf(old).length, q = photosOf(d).length, keepOld = a > z || p > q || (a === z && p >= q);
      out = keepOld ? { ...old } : { ...d };
      if (!out.ch && old.ch) out.ch = old.ch;
      out.guide = (d.guide?.updatedAt || 0) > (old.guide?.updatedAt || 0) ? d.guide : (old.guide ?? d.guide);
    } else if (old) return;
    jobs.push({ coll, id, out });
  };
  for (const c of f.cards) if (c?.id) plan("cards", String(c.id), c);
  for (const k of ["teams", "graders"]) for (const [id, d] of Object.entries(f[k] || {})) plan(k, id, d);
  const want = [...new Set(jobs.flatMap(j => photosOf(j.out)).filter(id => !id.includes("/")))];
  let n = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let id; (id = want.shift());) {
    const src = f.photos?.[id];
    if (/^data:image\/(jpeg|png|webp);base64,/.test(src || "")) {
      const blob = await (await fetch(src)).blob(); done[id] = (await upload(blob, `${me.id}/i-${id.replace(/\W/g, "")}.${blob.type === "image/png" ? "png" : "jpg"}`)).id;
    }
    step(`Copying photos… ${++n}`);
  } }));
  let saved = 0, missing = 0;
  for (const j of jobs) {
    for (const k of PHOTO_KEYS) if (j.out[k] && !j.out[k].includes("/")) { if (done[j.out[k]]) j.out[k] = done[j.out[k]]; else { delete j.out[k]; missing++; } }
    const { error } = await sb.from("slab_docs").upsert({ owner: me.id, coll: j.coll, id: j.id, data: j.out, updated_at: new Date().toISOString() }); if (error) throw error;
    if (j.coll === "cards") step(`Saving cards… ${++saved}`);
  }
  if (view === "mine") for (const c of ["teams", "graders", "cards"]) await refresh(c, true);
  return `Done. ${saved} card${saved === 1 ? "" : "s"} copied${missing ? `, ${missing} photo${missing === 1 ? "" : "s"} missing from the file` : ""}.`;
}

/* ---------- Start ---------- */
(async () => {
  if (!CFG.url || !CFG.key) { card(`<h1>Almost ready</h1><p>Slab Book's website is built, but its private storage isn't connected yet. Check back soon.</p>`); return; }
  try {
    sb = window.supabase.createClient(CFG.url, CFG.key, { auth: { storageKey: "slabbook.auth" } });
    const { data } = await sb.auth.getSession();
    if (RESET && data.session) return showNewPassword();
    if (data.session) await enter(data.session.user); else showLogin();
  } catch (e) { card(`<h1>Couldn't open Slab Book</h1><p>Check your connection and try again.</p><button onclick="location.reload()">Try again</button>`); }
})();
})();
