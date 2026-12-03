// A static, hash-routed front end over site/data/ (written by `hctsa-site build`) for the pyhctsa feature library.
// Objects: function (a registered pyhctsa operation, keyed by its id module.name) → call (one parameter setting, a
// feature label) → feature (one output of one call, a column of the feature matrix).
"use strict";

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };

const S = { index: null, feats: null, byId: new Map(), byName: new Map(), series: null, fn: new Map(), clusterOf: new Map(), cat: new Map(), tag: new Map(), tagOf: new Map() };

async function getJSON(p) { const r = await fetch(p, { cache: "no-cache" }); if (!r.ok) throw new Error(p); return r.json(); }
const fnData = name => { if (!S.fn.has(name)) S.fn.set(name, getJSON(`data/fn/${encodeURIComponent(name)}.json`)); return S.fn.get(name); };
const tagData = key => {   // a failed fetch is forgotten, so the next view retries it
  if (!S.tag.has(key)) S.tag.set(key, getJSON(`data/tag/${encodeURIComponent(key)}.json`).catch(e => { S.tag.delete(key); throw e; }));
  return S.tag.get(key);
};
async function seriesData() { if (!S.series) S.series = getJSON("data/series.json"); return S.series; }

// ---------- theme: dark by default; the choice is remembered per browser ----------
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("hctsa-theme", t); } catch (e) { /* storage unavailable: the choice lasts this visit */ }
  catColours();
  $("#theme").setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
}

// ---------- colour ----------
function oklch(L, C, h) {
  const a = C * Math.cos(h * Math.PI / 180), b = C * Math.sin(h * Math.PI / 180);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  const f = x => { x = Math.max(0, Math.min(1, x)); return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)); };
  return `rgb(${f(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s)},${f(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s)},${f(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)})`;
}
// Core categories, in the index's order: hue and a lightness offset per slot. The mark colours (--kc) were validated as a
// categorical palette in this order (dataviz validate_palette.js, adjacent pairs; CVD ΔE ≥ 13.5, normal ΔE ≥ 19.5, ≥ 3:1)
// on the dark surface #161b22 and the light surface. They are never the only cue: a category always shows its icon and name.
const CAT_TONE = [[78, -.042], [246, .021], [148, .013], [297, .068], [45, .036], [331, -.07], [103, -.058], [204, .041]];
function catColours() {
  const dark = isDark(), el = $("#catcss") || document.head.appendChild(Object.assign(document.createElement("style"), { id: "catcss" }));
  el.textContent = S.index.categories.map((c, i) => {
    if (!CAT_TONE[i]) return `.k-${c.key}{--kc:var(--fn-other);--kh:var(--fn-other);--kbg:var(--surface-2);--kline:var(--line)}`;  // Misc: no identity colour
    const [h, dl] = CAT_TONE[i];
    const v = dark ? { kc: oklch(.6 + dl, .14, h), kh: oklch(.8, .12, h), kbg: oklch(.2, .025, h), kline: oklch(.33, .06, h) }
                   : { kc: oklch(.58 + .9 * dl, .14, h), kh: oklch(.47, .13, h), kbg: oklch(.965, .022, h), kline: oklch(.87, .06, h) };
    return `.k-${c.key}{--kc:${v.kc};--kh:${v.kh};--kbg:${v.kbg};--kline:${v.kline}}`; }).join("");
}
const catMark = key => { const i = S.index.categories.findIndex(c => c.key === key);
  if (!CAT_TONE[i]) return css("--fn-other");
  const [h, dl] = CAT_TONE[i]; return isDark() ? oklch(.6 + dl, .14, h) : oklch(.58 + .9 * dl, .14, h); };
// 1000×1000 class colours, as on that site: 14 hues stepped by 5/14 of a turn, keyed by class letter (series identity only)
const classHue = letter => (25 + "ABCDEFGHIJKLMN".indexOf(letter) * 360 * 5 / 14) % 360;
const classDot = letter => isDark() ? oklch(.74, .13, classHue(letter)) : oklch(.66, .14, classHue(letter));
// clusters within a function: golden-angle hues
const clusterColour = k => isDark() ? oklch(.62, .1, (k * 137.508) % 360) : oklch(.8, .09, (k * 137.508) % 360);

// ---------- category icons: 48×48 line drawings of what each category measures ----------
const ICON = {
  distribution: `<path d="M5 41h38"/><path d="M8 41V32h6v9M14 41V20h6v21M20 41V11h8v30M28 41V18h6v23M34 41V30h6v11"/>`,
  serial: `<path d="M5 27h38" opacity=".45"/><path d="M9 27V8M15 27V14M21 27V21M27 27V36M33 27V31M39 27V25"/><circle cx="9" cy="8" r="2.2" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="2.2" fill="currentColor" stroke="none"/><circle cx="21" cy="21" r="2.2" fill="currentColor" stroke="none"/><circle cx="27" cy="36" r="2.2" fill="currentColor" stroke="none"/><circle cx="33" cy="31" r="2.2" fill="currentColor" stroke="none"/><circle cx="39" cy="25" r="2.2" fill="currentColor" stroke="none"/>`,
  stationarity: `<rect x="5" y="11" width="11" height="26" rx="2" stroke-dasharray="3 3" opacity=".55"/><rect x="18.5" y="11" width="11" height="26" rx="2" stroke-dasharray="3 3" opacity=".55"/><rect x="32" y="11" width="11" height="26" rx="2" stroke-dasharray="3 3" opacity=".55"/><path d="M5 24c2-7 4 7 6.5 0s4 6 6.5 0 4-7 6.5 0 4 6 6.5 0 4-6 6.5 0 3 5 5.5 0"/>`,
  spectral: `<path d="M5 41h38" opacity=".45"/><path d="M5 37c4 0 6-1 8-3 1-2 1.5-24 2.5-24S17 32 19 34s5 0 7-2 1.5-12 2.5-12 1 11 3 13 7 3 11.5 3"/>`,
  scaling: `<path d="M8 6v34h34" opacity=".45"/><path d="M12 35L40 9" stroke-dasharray="2 0"/><circle cx="15" cy="32" r="2.4" fill="currentColor" stroke="none"/><circle cx="22" cy="25" r="2.4" fill="currentColor" stroke="none"/><circle cx="29" cy="19.5" r="2.4" fill="currentColor" stroke="none"/><circle cx="36" cy="12.5" r="2.4" fill="currentColor" stroke="none"/>`,
  entropy: `<rect x="6" y="6" width="36" height="36" rx="7" opacity=".45"/><circle cx="14" cy="15" r="2.4" fill="currentColor" stroke="none"/><circle cx="28" cy="12" r="2.4" fill="currentColor" stroke="none"/><circle cx="35" cy="22" r="2.4" fill="currentColor" stroke="none"/><circle cx="20" cy="25" r="2.4" fill="currentColor" stroke="none"/><circle cx="31" cy="34" r="2.4" fill="currentColor" stroke="none"/><circle cx="13" cy="34" r="2.4" fill="currentColor" stroke="none"/><circle cx="24" cy="18" r="2.4" fill="currentColor" stroke="none"/>`,
  nonlinear: `<path d="M24 24c-4-8-9-12-13.5-12S4 16 4 22.5 9 34 14 32s6-4 10-8 7-9.5 11.5-9.5S44 17 44 24s-5 10.5-10 8.5-6-4.5-10-8.5"/><circle cx="11" cy="12.4" r="2" fill="currentColor" stroke="none"/><circle cx="35.5" cy="14.5" r="2" fill="currentColor" stroke="none"/>`,
  misc: `<rect x="6" y="6" width="36" height="36" rx="8" stroke-dasharray="4 4" opacity=".6"/><circle cx="16" cy="24" r="2.6" fill="currentColor" stroke="none"/><circle cx="24" cy="24" r="2.6" fill="currentColor" stroke="none"/><circle cx="32" cy="24" r="2.6" fill="currentColor" stroke="none"/>`,
  forecasting: `<path d="M24 6v36" stroke-dasharray="2 3" opacity=".45"/><path d="M5 30l4-6 4 4 4-8 4 5 3-2"/><path d="M24 23l18-6" stroke-dasharray="3 3"/><path d="M24 23l18-15M24 23l18 5" opacity=".5"/>`,
};
const catIcon = (key, cls = "") => ICON[key] ? `<span class="caticon ${cls}" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${ICON[key]}</svg></span>` : "";
const catOf = id => S.cat.get(S.index.functions[id]?.cat) || null;
// A function name wears its core category's colour (the category's text-weight step, --kh); Misc functions are gray.
// Functions are keyed by id (module.name) and shown by name.
const fnCls = id => `fnn k-${S.index.functions[id]?.cat || "none"}`;
const fnName = id => `<span class="${fnCls(id)}">${esc(S.index.functions[id]?.name || id)}</span>`;
const catBadge = (key, small) => { const c = S.cat.get(key); return c ? `<a class="catbadge k-${key}${small ? " sm" : ""}" href="#/cat/${key}">${catIcon(key)}<span>${esc(c.name)}</span></a>` : ""; };

// ---------- formatting ----------
const fmt = v => v == null ? "–" : Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(2) : String(+v.toPrecision(4));
const nfmt = n => n.toLocaleString("en-US");
const fnLink = (id, feat) => `#/fn/${encodeURIComponent(id)}${feat ? "/" + encodeURIComponent(feat) : ""}`;
// the series a call is given, when not the z-scored series (index.inputs has the long descriptions)
const INPUT_SHORT = { raw: "raw series", abs: "absolute values", rawabs: "absolute raw values", diff1: "increments",
  mag: "magnitudes, z-scored", sign: "signs, z-scored", dec: "decimated, phase-averaged",
  decrank: "decimated by rank delay, phase-averaged", lindt: "linearly detrended" };
const s1000URL = (cls, id) => `${S.index.corpus.url}#/class/${cls}/${id}`;
// ---------- visit counts: GoatCounter (anonymous, no cookies), on the live site only ----------
// Each page (#/tags, #/fn/<id>, #/fn/<id>/<feature>, ...) counts as a view, e.g. /pyhctsa-companion/#/tag/trend.
// Visit /pyhctsa-companion/#toggle-goatcounter once in a browser to stop counting it.
const GC = location.hostname === "dynamicsandneuralsystems.github.io", GC_SITE = "pyhctsa-companion";  // GoatCounter site code
const gcQueue = []; let gcLast = "";
function track(hash = location.hash) {
  if (!GC) return;
  const path = location.pathname + (hash || "#/");
  if (path === gcLast) return; gcLast = path;
  if (window.goatcounter?.count) window.goatcounter.count({ path }); else gcQueue.push(path);
}
if (GC) {
  window.goatcounter = { no_onload: true };
  const s = document.createElement("script");
  s.async = true; s.src = "https://gc.zgo.at/count.js"; s.dataset.goatcounter = `https://${GC_SITE}.goatcounter.com/count`;
  s.onload = () => { while (gcQueue.length) window.goatcounter.count({ path: gcQueue.shift() }); };
  document.head.appendChild(s);
}
// Review mode (a build with `review: true`): draft labels, reference details filled in beyond the docstring, noted
// discrepancies and the tagging review notes. Set from index.json at load.
let REVIEW = false;

// A feature reads as its call → output: the function name in bold, then its arguments (and the input, when not the
// z-scored series), an arrow, and the output field. pyhctsa's feature name (e.g. ac_3) is secondary: in an (i) hint.
function featLabel(f, { info = true } = {}) {
  const [id, args, inp] = S.index.calls[f.call] || [f.fn, "", "z"];
  const on = INPUT_SHORT[inp] ? `<span class="fin">on the ${esc(INPUT_SHORT[inp])}</span>` : "";
  return `<span class="fl"><b class="${fnCls(id)}">${esc(S.index.functions[id]?.name || id)}</b><span class="fa">(${esc(args)})</span>${on}${f.field ? `<span class="fx" aria-label="output">→</span><span class="ff">${esc(f.field)}</span>` : ""}${info ? infoHint(f) : ""}</span>`;
}
const infoHint = f => `<span class="fi" tabindex="0" role="note" data-hint="pyhctsa feature name&lt;span&gt;${esc(f.name)} · column ${f.id}&lt;/span&gt;" aria-label="pyhctsa feature name ${esc(f.name)}">i</span>`;
const featText = f => { const [id, args, inp] = S.index.calls[f.call] || [f.fn, "", "z"];
  return `${esc(S.index.functions[id]?.name || id)}(${esc(args)})${INPUT_SHORT[inp] ? ` on the ${esc(INPUT_SHORT[inp])}` : ""}${f.field ? ` → ${esc(f.field)}` : ""}`; };

// Description text (cards and sentences): `code` in the code font, $...$ typeset with KaTeX. The KaTeX script loads
// deferred, so math is marked up first and typeset() fills it in, now or once the script arrives.
const rich = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>")
  .replace(/\$([^$]+)\$/g, (_, t) => `<span class="tex" data-tex="${t}">${t}</span>`);
function typeset(root = document) {
  if (!window.katex) return;
  root.querySelectorAll(".tex:not([data-done])").forEach(el => {
    try { katex.render(el.dataset.tex, el, { throwOnError: false }); } catch (e) { /* leave the source text */ }
    el.dataset.done = "1";
  });
}
addEventListener("katex-ready", () => typeset());
new MutationObserver(() => typeset()).observe(document.documentElement, { childList: true, subtree: true });

const listJoin = xs => xs.length <= 1 ? xs.join("") : xs.length === 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
const setNav = k => document.querySelectorAll("nav a").forEach(a => a.classList.toggle("on", a.dataset.nav === k));
const h3 = t => `<h3 class="lbl">${t}</h3>`;

// ---------- drawing ----------
function fit(cv) {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  cv.width = Math.max(1, Math.round(r.width * d)); cv.height = Math.max(1, Math.round(r.height * d));
  const g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0);
  return [g, r.width, r.height];
}
function trace(cv, x, color = css("--trace")) {
  const [g, W, H] = fit(cv);
  let lo = Infinity, hi = -Infinity;
  for (const v of x) if (v != null) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!(hi > lo)) { hi = lo + 1; lo -= 1; }
  g.strokeStyle = color; g.lineWidth = x.length > 400 ? 1 : 1.3; g.lineJoin = "round"; g.beginPath();
  x.forEach((v, i) => { const X = i / (x.length - 1) * (W - 1), Y = 2 + (1 - (v - lo) / (hi - lo)) * (H - 4); i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
  g.stroke();
}
const tip = (e, html) => { const t = $("#tip"); if (!html) { t.hidden = true; return; } t.innerHTML = html; t.hidden = false;
  const host = $("#modal").open ? $("#modal") : document.body;  // a modal dialog sits in the top layer, above any z-index
  if (t.parentElement !== host) host.appendChild(t);
  const r = t.getBoundingClientRect(); t.style.left = Math.min(innerWidth - r.width - 8, e.clientX + 14) + "px"; t.style.top = Math.min(innerHeight - r.height - 8, e.clientY + 14) + "px"; };

// ---------- boot ----------
async function boot() {
  const [ix, ft] = await Promise.all([getJSON("data/index.json"), getJSON("data/features.json")]);
  S.index = ix;
  REVIEW = !!ix.review;
  for (const c of ix.categories) S.cat.set(c.key, c);
  for (const t of ix.tags || []) S.tagOf.set(t.key, t);
  catColours();
  const c = Object.fromEntries(ft.cols.map((k, i) => [k, i]));
  S.feats = ft.rows.map(r => ({ id: r[c.id], name: r[c.name], fn: r[c.fn], call: r[c.call], field: r[c.field], d: r[c.d], clean: !!r[c.clean], bar: r[c.bar] || "",
    tx: r[c.tx], ty: r[c.ty], ux: r[c.ux], uy: r[c.uy], cl: r[c.clnd] }));
  for (const f of S.feats) { S.byId.set(f.id, f); S.byName.set(f.name, f);
    if (f.clean) { if (!S.clusterOf.has(f.cl)) S.clusterOf.set(f.cl, []); S.clusterOf.get(f.cl).push(f.id); } }
  $("#theme").onclick = () => { setTheme(isDark() ? "light" : "dark"); rerender(); };
  setTheme(document.documentElement.dataset.theme || "dark");
  addEventListener("hashchange", route);
  wireModal(); wireSearch();
  route();
}
function rerender() { $("#view").dataset.fn = ""; route(); }

// ---------- landing ----------
const nFeat = fns => fns.reduce((a, f) => a + S.index.functions[f].features, 0);
function catCards() {
  return S.index.categories.map(c => `<a class="ccat k-${c.key}" href="#/cat/${c.key}">${catIcon(c.key, "lg")}
    <div><h3>${esc(c.name)}</h3><span class="n">${c.functions.length} functions · ${nfmt(nFeat(c.functions))} features</span></div>
    <p>${esc(c.blurb)}</p></a>`).join("");
}
// pyhctsa's own grouping of its functions: the operations modules
function moduleCards() {
  return S.index.modules.map(p => `<a class="fcard" href="#/module/${p.code}"><div class="row"><span class="code">${esc(p.code)}</span>
      <span class="n">${p.functions.length} fn · ${nfmt(nFeat(p.functions))}</span></div><p>${p.functions.map(f => esc(S.index.functions[f].name)).join(" · ")}</p></a>`).join("");
}
function viewHome() {
  setNav("");
  const k = S.index.counts;
  $("#view").innerHTML = `<div class="land">
    ${S.index.prerelease ? `<div class="stamp" role="note" aria-label="Pre-release: this site is not yet publicly released"><b>Pre-release</b><span>not yet publicly released</span></div>` : ""}
    <h1>An interactive, explorable library of over 6000 time-series features</h1>
    <p class="lede"><a href="${S.index.repo}" target="_blank" rel="noopener">pyhctsa</a> computes thousands of time-series features, drawn from methods across science. Here each method is explained and laid out
      with its code, every parameter setting the default feature set runs it with, each output it returns, and how it behaves on the
      <a href="${S.index.corpus.url}" target="_blank" rel="noopener">1000×1000 collection</a> of simulated time series: its values,
      the series it ranks highest and lowest, and the other methods it most resembles.</p>
    <div class="stats">
      <div><b>${nfmt(k.functions)}</b><span>functions</span></div>
      <div><b>${nfmt(k.calls)}</b><span>parameter settings</span></div>
      <div><b>${nfmt(k.features)}</b><span>features</span></div>
      <div><b>${nfmt(k.clean)}</b><span>defined on all 1000 series</span></div>
    </div>
    <div class="hier"><b>function</b> e.g. autocorr → <b>call</b> one parameter setting, autocorr(tau=3) → <b>feature</b> one output of one call</div>
    <h2 class="sect">Categories</h2>
    <div class="cgrid8">${catCards()}</div>
    ${bcCells().length ? `<h2 class="sect">Tags</h2>
    <p class="sub">What does each feature respond to, and what does it ignore? Features are tested on datasets built for one property at a time, such as a trend, a change of scale or a shuffle of its values, and tagged by how it behaves. <a href="#/tags">How tags work</a> · <a href="#/find">Find features by their tags</a></p>
    <div class="tagrows">${S.index.barcode.groups.map(g => { const cs = bcCells().filter(c => c.group === g.name);
      return cs.length ? `<div class="tagrow"><span class="bcgl">${esc(g.name)}</span><div class="chips">${cs.map(c => `<a class="chip tagchip k-${c.kind}${isExtra(c) ? " x" : ""}" href="#/tag/${c.tags[0]}">${tagSvg(c.svg)}${esc(c.label)}</a>`).join("")}</div></div>` : ""; }).join("")}</div>` : ""}</div>`;
}

// ---------- function tables ----------
const fState = { sort: "name", dir: 1 };
function fnTable(names, { showCat = true } = {}) {
  const F = S.index.functions, key = fState.sort;
  const val = n => key === "name" ? F[n].name : key === "distinct" ? F[n].distinct / Math.max(1, F[n].clean) : F[n][key];
  names = [...names].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * fState.dir);
  const th = (k, t, num) => `<th class="${num ? "num" : ""} ${k === "outputs" || k === "clean" ? "hide-sm" : ""}"><a href="javascript:void 0" data-sort="${k}">${t}${fState.sort === k ? (fState.dir > 0 ? " ▲" : " ▼") : ""}</a></th>`;
  return `<table class="ftable"><thead><tr>${th("name", "Function")}${th("calls", "Calls", 1)}${th("outputs", "Outputs", 1)}${th("features", "Features", 1)}${th("clean", "Clean", 1)}${th("distinct", `Distinct at |ρ| ≥ ${S.index.near_dup}`, 1)}</tr></thead><tbody>${names.map(n => {
    const f = F[n], d = f.clean ? f.distinct / f.clean : 0;
    return `<tr class="link" data-href="${fnLink(n)}"><td><div class="fnrow">${showCat && f.cat ? `<span class="k-${f.cat}" title="${esc(S.cat.get(f.cat).name)}">${catIcon(f.cat, "sm")}</span>` : showCat ? '<span class="caticon sm none"></span>' : ""}<a class="fn" href="${fnLink(n)}">${fnName(n)}</a><span class="mod">${esc(f.module)}</span></div><div class="muted">${rich(f.summary)}</div></td>
      <td class="num">${f.calls}</td><td class="num hide-sm">${f.outputs}</td><td class="num">${nfmt(f.features)}</td><td class="num hide-sm">${nfmt(f.clean)}</td>
      <td class="num">${f.clean ? `${f.distinct}<span class="dbar"><i style="width:${(100 * d).toFixed(0)}%"></i></span>` : "–"}</td></tr>`;
  }).join("")}</tbody></table>`;
}
function wireTable(el, names, opts) {
  el.addEventListener("click", e => {
    const s = e.target.closest("[data-sort]");
    if (s) { e.preventDefault(); const k = s.dataset.sort; fState.dir = fState.sort === k ? -fState.dir : (k === "name" ? 1 : -1); fState.sort = k; el.innerHTML = fnTable(names, opts); return; }
    const tr = e.target.closest("tr.link"); if (tr && !e.target.closest("a")) location.hash = tr.dataset.href;
  });
}
function viewFamilies() {
  setNav("families");
  const names = Object.keys(S.index.functions);
  $("#view").innerHTML = `<div class="page-h"><h1>All functions</h1></div>
    <p class="sub">${names.length} functions in ${S.index.categories.length - 1} categories and Misc. <em>Distinct</em> counts the groups a function's clean features fall into when features correlating at |ρ| ≥ ${S.index.near_dup} across the 1000×1000 series are merged: a low count means its parameter settings give near-duplicate features.</p>
    <div class="cgrid8 compact" style="margin-bottom:34px">${catCards()}</div><div id="tbl">${fnTable(names)}</div>
    <h2 class="sect">By pyhctsa module</h2><div class="grid">${moduleCards()}</div>`;
  wireTable($("#tbl"), names);
}
function viewCategory(key) {
  setNav("families");
  const c = S.cat.get(key);
  if (!c) return viewFamilies();
  $("#view").innerHTML = `<div class="crumbs"><a href="#/families">Functions</a> ›</div>
    <div class="cat-h k-${key}">${catIcon(key, "xl")}<div><h1>${esc(c.name)}</h1><p class="sub">${esc(c.blurb)}</p>
      <p class="muted">${c.functions.length} functions, ${nfmt(nFeat(c.functions))} features</p></div></div>
    <div id="tbl">${fnTable(c.functions, { showCat: false })}</div>`;
  wireTable($("#tbl"), c.functions, { showCat: false });
}
function viewModule(code) {
  setNav("families");
  const p = S.index.modules.find(x => x.code === code);
  if (!p) return viewFamilies();
  $("#view").innerHTML = `<div class="crumbs"><a href="#/families">Functions</a> ›</div>
    <div class="page-h"><span class="code">pyhctsa.operations.${esc(p.code)}</span></div>
    <p class="sub">The ${p.functions.length} functions of this pyhctsa module, with the category each is placed in.</p><div id="tbl">${fnTable(p.functions)}</div>`;
  wireTable($("#tbl"), p.functions);
}

// ---------- function page ----------
const gState = { color: "redundancy", tag: 0 };
function argInfo(fd) {
  // which arguments vary across the calls (shown as grid columns) and which are fixed (stated once); an argument a call
  // leaves out takes its default. The input series counts as an argument when it varies.
  const set = new Set(fd.calls.flatMap(c => Object.keys(c.args)));
  const vary = [], fixed = [];
  const inputs = [...new Set(fd.calls.map(c => c.input))];
  if (inputs.length > 1) vary.push({ key: "input", name: "input", vals: inputs, of: c => INPUT_SHORT[c.input] || "z-scored" });
  for (const a of fd.args.filter(a => set.has(a.name))) {
    const of = c => c.args[a.name] ?? `${a.default ?? "–"} (default)`;
    const vals = [...new Set(fd.calls.map(of))];
    (vals.length > 1 ? vary : fixed).push({ key: a.name, name: a.name, vals, of });
  }
  return { vary, fixed, inputs };
}
function viewFunction(name, feat) {
  setNav("families");
  if (!S.index.functions[name]) {   // a bare name, or an old (MATLAB) name, resolves to its id when unambiguous
    const hits = Object.keys(S.index.functions).filter(id => S.index.functions[id].name === name || S.index.functions[id].alias === name);
    if (hits.length === 1) { location.replace(fnLink(hits[0], feat)); return; }
  }
  const meta = S.index.functions[name];
  if (!meta) { $("#view").innerHTML = `<p>No function called <code>${esc(name)}</code>.</p>`; return; }
  const render = fd => {
    if ($("#view").dataset.fn !== name) {
      $("#view").dataset.fn = name;
      renderFunction(fd);
    }
    if (feat) openFeature(fd, feat); else closeModal(false);
  };
  if ($("#view").dataset.fn === name && S.fn.has(name)) return fnData(name).then(render);
  $("#view").dataset.fn = "";
  $("#view").innerHTML = `<p class="muted">Loading ${esc(name)}…</p>`;
  fnData(name).then(render).catch(e => { $("#view").innerHTML = `<p>Could not load ${esc(name)}: ${esc(e.message)}</p>`; });
}
function renderFunction(fd) {
  const meta = S.index.functions[fd.id], ai = argInfo(fd), cat = catOf(fd.id);
  const cardArgs = fd.card?.arguments || {};
  const argRows = fd.args.map(a => {
    const used = [...new Set(fd.calls.map(c => c.args[a.name]).filter(v => v != null))];
    const text = cardArgs[a.name] ? `<p class="about">${rich(cardArgs[a.name])}</p>` : '<p class="muted">(not described)</p>';
    const dflt = "default" in a ? `<span class="muted">default</span> <code>${esc(a.default)}</code>` : '<span class="muted">required</span>';
    return `<tr><td><code>${esc(a.name)}</code></td><td>${text}</td>
      <td><div class="vals">${used.length ? used.slice(0, 40).map(v => `<code>${esc(v)}</code>`).join("") + (used.length > 40 ? `<span class="muted">+${used.length - 40}</span>` : "") : dflt}</div></td></tr>`;
  }).join("");
  const inputNote = ai.inputs.map(x => esc(S.index.inputs[x] || x)).join("; ");
  const rel = fd.related.length ? fd.related.map(([g, c]) => { const k = S.index.functions[g]?.cat;
      return `<a class="chip" href="${fnLink(g)}">${k ? `<span class="k-${k}">${catIcon(k, "xs")}</span>` : ""}${fnName(g)} <em>${c}</em></a>`; }).join("")
    : `<span class="muted">No other function has a feature at |ρ| ≥ ${S.index.near_dup} among this function's features' nearest neighbors.</span>`;
  const crumb = cat ? `<a href="#/cat/${cat.key}">${esc(cat.name)}</a>` : `<a href="#/module/${fd.module}">${esc(fd.module)}</a>`;
  $("#view").innerHTML = `<div class="crumbs"><a href="#/families">Functions</a> › ${crumb} ›</div>
    <div class="page-h">${cat ? catBadge(cat.key) : ""}<h1 class="mono">${fnName(fd.id)}</h1></div>
    <p class="lede ${cat ? `k-${cat.key}` : "k-none"}">${fd.card ? rich(fd.card.summary) : esc(fd.summary)}</p>
    ${fd.variant_of ? `<p class="variant">A variant of <a href="${fnLink(fd.variant_of)}">${fnName(fd.variant_of)}</a>: it measures the same kind of property in a different way.</p>` : ""}
    ${fd.variants?.length ? `<p class="variant">Variants of this function: ${fd.variants.map(v => `<a href="${fnLink(v)}">${fnName(v)}</a>`).join(", ")}.</p>` : ""}
    <div class="fn-top">
      <div class="panel">${fd.card ? `<h3 class="lbl">What it measures${REVIEW && fd.card.status !== "reviewed" ? ' <span class="rv">draft</span>' : ""}</h3>
        ${fd.card.figure ? `<figure class="schem"><img src="${esc(fd.card.figure)}" alt="Schematic of ${esc(fd.name)}">${fd.card.figure_caption ? `<figcaption>${rich(fd.card.figure_caption)}</figcaption>` : ""}</figure>` : ""}
        <p class="about">${rich(fd.card.algorithm)}</p>
        ${fd.references.length ? `<div class="refs-in">${refList(fd.references)}</div>` : ""}` : `${h3("What it measures")}<p class="muted">Not yet described; see the documentation.</p>`}</div>
      <div>
        <div class="facts"><div><b>${meta.calls}</b><span>parameter settings</span></div><div><b>${meta.outputs}</b><span>outputs per call</span></div>
          <div><b>${nfmt(meta.features)}</b><span>features</span></div><div><b>${nfmt(meta.clean)}</b><span>defined on all series</span></div>
          <div><b>${meta.distinct}</b><span>distinct at |ρ| ≥ ${S.index.near_dup}</span></div></div>
        <pre class="pyimp">from pyhctsa.operations.${esc(fd.module)} import ${esc(fd.name)}</pre>
        <div class="links"><a class="btn" href="${fd.docs}" target="_blank" rel="noopener">Documentation ↗</a><a class="btn" href="${fd.source}" target="_blank" rel="noopener">Source ↗</a></div>
        <p class="muted" style="margin:14px 0 6px">Input: the ${inputNote}.</p>
        <h3 class="lbl" style="margin:18px 0 8px">Most similar functions</h3>
        <div class="chips">${rel}</div>
        <p class="muted" style="margin-top:6px">Counts of this function's features whose nearest neighbors (|ρ| ≥ ${S.index.near_dup}) come from another function.</p>
      </div>
    </div>
    ${!fd.card && fd.references.length ? `<section><h2>References</h2>${refList(fd.references)}</section>` : ""}
    ${fd.card?.implementation ? `<section><h2>In pyhctsa</h2><p class="about impl">${rich(fd.card.implementation)}</p></section>` : ""}
    ${fd.args.length ? `<section><h2>Arguments</h2><table class="args"><tbody>${argRows}</tbody></table></section>` : ""}
    ${outputsSection(fd)}
    ${tagsSection(fd)}
    <section><h2>Every feature: parameter settings × outputs</h2>
      <div class="gridctl"><span>Each square is one feature: one output (column) of one parameter setting (row). Color by</span>
        <span class="seg" id="gcol"><button data-c="redundancy">Redundancy</button><button data-c="median">Median value</button><button data-c="quality">Defined on</button>${bcCells().length ? '<button data-c="tag">Tag</button>' : ""}</span>
        ${bcCells().length ? `<select id="gtag" aria-label="Tag to color by" hidden>${bcCells().map((c, i) => `<option value="${i}"${i === gState.tag ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select>` : ""}</div>
      ${ai.fixed.length ? `<p class="muted" style="margin:-4px 0 10px">Fixed in every setting: ${ai.fixed.map(a => `<code>${esc(a.name)} = ${esc(a.vals[0])}</code>`).join(", ")}</p>` : ""}
      <div class="legend" id="glegend"></div>
      <div class="cgrid-wrap" style="margin-top:10px">${callGrid(fd, ai)}</div>
    </section>`;
  $("#gcol").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { gState.color = b.dataset.c; colourGrid(fd); } });
  $("#gtag")?.addEventListener("change", e => { gState.tag = +e.target.value; colourGrid(fd); });
  const grid = $(".cgrid");
  grid.addEventListener("click", e => { const c = e.target.closest(".cell"); if (c) location.hash = fnLink(fd.id, c.dataset.name); });
  grid.addEventListener("mousemove", e => { const c = e.target.closest(".cell"); tip(e, c && c.dataset.tip); });
  grid.addEventListener("mouseleave", () => tip(null));
  colourGrid(fd);
}
function outputsSection(fd) {
  // what each output field means (the card's `fields`)
  const g = fd.card?.fields;
  if (!g) return "";
  const label = fs => fs.length === 1 ? (fs[0] ? `<code>${esc(fs[0])}</code>` : '<span class="muted">value</span>')
    : fs.length <= 3 ? fs.map(f => `<code>${esc(f)}</code>`).join(" ") : `<code>${esc(fs[0])}</code> … <code>${esc(fs[fs.length - 1])}</code> <span class="muted">(${fs.length})</span>`;
  const rows = g.map(r => `<tr><td>${label(r.fields)}</td><td>${r.text ? `<p class="about">${rich(r.text)}</p>` : '<span class="muted">(not described)</span>'}</td></tr>`).join("");
  return `<section><h2>Outputs</h2><table class="args outs"><tbody>${rows}</tbody></table></section>`;
}
// ---------- the tag barcode ----------
// Cells in groups (index.barcode), each reading one tag: 0 not detected (below the tag's chance floor, or
// not earned), 1 above chance, 2 standout (above chance and in the top 15% of features, or earned). Strengths are teal
// and caveats orange (validated as a pair in both themes); unscored cells are gray. A floor is the tag's chance level:
// the 99.9th percentile of the score of a feature unrelated to the property, simulated on the tag's own datasets.
const tagBar = v => `<span class="tbar" aria-hidden="true"><i style="width:${(100 * v).toFixed(0)}%"></i></span>`;
const earnedMark = `<span class="earned" title="Earns the tag by its rule">earned</span>`;
const bcCells = () => S.index.barcode?.cells || [];
const BC_WORD = { strength: ["Not detected", "Above chance", "Standout"], caveat: ["No caveat", "Above chance", "Strong caveat"] };
// what a cell reads, where it is not simply its one tag
const BC_NOTE = {
  "raw-units": "Changes when the series is multiplied by a constant (spread) or has a constant added (level); the cell shows the larger of the two scores.",
  "sampling-rate": "Changes when the series is downsampled: the cell shows one minus the sampling-rate invariance score.",
};
// extra context shown under a cell's detail
const BC_ALSO = {
  "mean-drift": "Controlled against added slow stationary noise, so tracking the timescale alone does not earn it; autocorrelations at long lags (7 or more) still can, because a drift across the whole record raises long-lag correlation.",
};
// a tag's icon (sanitized line drawing from the export), drawn in currentColor
const tagSvg = (inner, cls = "") => inner ? `<svg class="ticon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>` : "";
const isExtra = c => c.tier === "extra";
const topText = p => `top ${Math.max(1, Math.ceil(100 * (1 - p)))}%`;
const bcVerdict = (c, v) => !v ? "Not scored" : v[2] < 0 ? "Unreliable" : c.how === "earned" ? (v[2] === 2 ? "Earned" : "Not earned") : c.invar ? ["Not invariant", "Invariant", "Highly invariant"][v[2]] : BC_WORD[c.kind][v[2]];
const bcState = (c, v) => !v || v[2] < 0 ? "na" : `s${v[2]}`;
// population histogram of the cell's value (square-root heights), the floor as a hairline and this feature's value as a marker
function bcHist(c, v) {
  const W = 220, H = 38, n = c.hist, mx = Math.sqrt(Math.max(...n, 1)), bw = W / n.length;
  const bars = n.map((k, i) => { const h = k ? Math.max(1, Math.sqrt(k) / mx * (H - 8)) : 0; return `<rect x="${(i * bw + .5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${h.toFixed(1)}" opacity=".35"/>`; }).join("");
  const fl = c.floor != null ? `<line x1="${c.floor * W}" x2="${c.floor * W}" y1="6" y2="${H}" stroke="currentColor" stroke-width="1" opacity=".6"/>` : "";
  const x = v ? Math.min(W - 4, Math.max(4, v[0] * W)) : 0;
  const mk = v ? `<line x1="${x}" x2="${x}" y1="6" y2="${H}" stroke="currentColor" stroke-width="2"/><circle cx="${x}" cy="4" r="3.5"/>` : "";
  return `<svg class="bch" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="currentColor" aria-hidden="true">${bars}${fl}${mk}</svg>
    <div class="bcax"><i>0</i><i>${c.floor != null ? `thin line: ${c.invar ? "invariance" : "chance"} floor · dot: this feature` : "dot: this feature"}</i><i>1</i></div>`;
}
function bcDetail(c, v, f, { links = false } = {}) {
  const T = c.tags.map(k => S.tagOf.get(k)), t0 = T[0];
  const what = BC_NOTE[c.key] || t0.description;
  const raw = c.tags.length > 1 ? c.tags.map(k => f.tags?.[k] ? `${S.tagOf.get(k).name.toLowerCase()} ${f.tags[k][0].toFixed(2)}` : "").filter(Boolean).join(", ")
    : c.how === "invert" && f.tags?.[c.tags[0]] ? `invariance ${f.tags[c.tags[0]][0].toFixed(2)}` : "";
  const val = !v ? "This feature was not scored on this tag." : v[2] < 0 ? "Not scored: this feature's values vary too little between the test processes for the score to mean anything." : c.how === "earned"
    ? `Score ${v[0].toFixed(2)}: ${esc(t0.score_meaning.charAt(0).toLowerCase() + t0.score_meaning.slice(1))} ${esc(t0.rule)}`
    : `Score ${v[0].toFixed(2)}${raw ? ` (${esc(raw)})` : ""} · ${c.invar ? "invariance floor" : "chance floor"} ${c.floor} · ${topText(v[1])} of ${c.unreliable ? "reliably scored " : ""}features`;
  return `<div class="bct">${tagSvg(c.svg)}<b>${esc(c.label)}</b><em class="vd ${bcState(c, v)} k-${c.kind}">${bcVerdict(c, v)}</em></div>
    <div class="bcw">${esc(what)}</div>${isExtra(c) ? `<div class="bcm"><b>Experimental tag.</b> ${esc(c.tier_note)}</div>` : ""}
    ${links ? T.map(t => t.explanation ? `<p class="bce">${esc(t.explanation)}</p>` : "").join("") : ""}
    ${BC_ALSO[c.key] ? `<div class="bcm">${esc(BC_ALSO[c.key])}</div>` : ""}${v && v[2] >= 0 ? bcHist(c, v) : ""}<div class="bcv">${val}</div>
    ${c.how !== "earned" ? `<div class="bcm">${esc(t0.score_meaning)}</div>` : ""}
    ${links ? `<div class="bcl">${T.map(t => `<a href="#/tag/${t.key}">All features on ${esc(t.name.toLowerCase())} →</a>`).join("")}</div>` : `<div class="bcm">Click the cell for the full explanation.</div>`}`;
}
// the highlights: standout strengths (earned first, then by rank), and caveats
function bcHighlights(bar) {
  const C = bcCells(), on = C.map((c, i) => ({ c, i, v: bar[i] })).filter(x => x.v && x.v[2] >= 0 && !isExtra(x.c));   // experimental tags are not highlighted
  const str = on.filter(x => x.c.kind === "strength" && x.v[2] === 2).sort((a, b) => (b.c.how === "earned") - (a.c.how === "earned") || b.v[1] - a.v[1]);
  const cav = on.filter(x => x.c.kind === "caveat" && x.v[2] === 2).sort((a, b) => b.v[1] - a.v[1]);   // strong caveats only
  return { str, cav };
}
// a group whose cells are all experimental says so
const groupLabel = g => bcCells().filter(c => c.group === g).every(isExtra) ? `${g} · experimental` : g;
function bcBlock(f) {
  if (!bcCells().length) return "";
  if (!f.bar) {
    if (!f.tagnote) return "";
    const near = (f.nb || []).map(([id, r]) => [S.byId.get(id), r]).find(([g]) => g && g.bar && /[012]/.test(g.bar));
    return `<div class="m-tags"><div>${h3("Tags")}<p class="muted" style="margin:0;max-width:75ch">${f.tagnote === "new"
      ? "This feature was added to pyhctsa after the tags were last scored, so it has no tags yet."
      : "This feature's definition changed after the tags were last scored, so its earlier tags are not shown. They return with the next scoring run."}${
      near ? ` Its most similar tagged feature on the 1000×1000 series is <a href="${fnLink(near[0].fn, near[0].name)}">${featLabel(near[0], { info: false })}</a>${miniBar(near[0].bar)} (|ρ| = ${Math.abs(near[1]).toFixed(2)}).` : ""}</p></div></div>`;
  }
  const C = bcCells(), { str, cav } = bcHighlights(f.bar);
  const badge = x => `<button class="sig k-${x.c.kind}" data-bc="${x.i}">${tagSvg(x.c.svg)}${esc(x.c.badge)}${x.c.how === "earned" ? "" : `<em>${topText(x.v[1])}</em>`}</button>`;
  const sig = str.slice(0, 3).map(badge).join("") + (str.length > 3 ? `<span class="muted">+${str.length - 3} more in the barcode</span>` : "")
    + cav.slice(0, 2).map(badge).join("");
  const groups = S.index.barcode.groups.map(g => `<div class="bcg"><span class="bcgl">${esc(groupLabel(g.name))}</span><div class="bcc">${C.map((c, i) => c.group !== g.name ? "" :
    `<button class="bcell k-${c.kind} ${bcState(c, f.bar[i])}${isExtra(c) ? " x" : ""}" data-bc="${i}" aria-label="${esc(c.label)}${isExtra(c) ? " (experimental)" : ""}: ${bcVerdict(c, f.bar[i])}">${tagSvg(c.svg)}</button>`).join("")}</div></div>`).join("");
  const rows = C.map((c, i) => { const v = f.bar[i];
    return `<tr><td>${esc(c.label)}${isExtra(c) ? ' <span class="muted">(experimental)</span>' : ""}</td><td>${bcVerdict(c, v)}</td><td class="r">${v && v[2] >= 0 ? v[0].toFixed(2) : "–"}</td><td class="r">${c.how === "earned" ? "rule" : c.floor}</td><td class="r">${v && v[2] >= 0 && c.how !== "earned" ? topText(v[1]) : "–"}</td></tr>`; }).join("");
  return `<div class="m-tags"><div>${h3("Tags")}<div class="sigs">${sig || '<span class="muted">No core tag stands out for this feature, and it has no strong caveat.</span>'}</div></div>
      <div class="bc" role="group" aria-label="Tag barcode">${groups}</div></div>
    <div class="bcd" id="bcd" hidden></div>
    <details class="bcdet"><summary>All tags as a table</summary><table class="nbrs"><thead><tr><th>Tag</th><th>Verdict</th><th class="r">Score</th><th class="r">Floor</th><th class="r">Rank</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted">Scores from 0 to 1, each on datasets built for that tag (not the 1000×1000 series). Faded cells are experimental tags (<a href="#/tags">see Tags</a>); they are not used for the highlights above. Above chance means at or above the tag's chance floor (the 99.9th percentile of the score of a feature unrelated to the property, simulated on the tag's datasets); standout, also in the top 15% of features.</p></details>`;
}
function wireBarcode(f) {
  const root = $("#m-body"), pin = $("#bcd");
  if (!pin) return;
  let open = -1;
  root.querySelectorAll("[data-bc]").forEach(el => {
    const i = +el.dataset.bc, c = bcCells()[i];
    el.addEventListener("mouseenter", e => tip(e, `<div class="tipbc">${bcDetail(c, f.bar[i], f)}</div>`));
    el.addEventListener("mousemove", e => tip(e, `<div class="tipbc">${bcDetail(c, f.bar[i], f)}</div>`));
    el.addEventListener("mouseleave", () => tip(null));
    el.addEventListener("click", () => {
      tip(null); open = open === i ? -1 : i; pin.hidden = open < 0;
      root.querySelectorAll(".bcell").forEach(b => b.setAttribute("aria-pressed", +b.dataset.bc === open));
      if (open >= 0) pin.innerHTML = bcDetail(c, f.bar[i], f, { links: true });
    });
  });
}
// a mini barcode for lists: one hit target, whose hint names the highlights
function miniBar(str) {
  if (!str || !bcCells().length) return "";
  const C = bcCells(), st = [...str], v = st.map(ch => ch === "-" ? null : [0, 0, +ch]);
  const { str: hi, cav } = bcHighlights(v);
  const names = xs => xs.map(x => esc(x.c.label.toLowerCase())).join(", ");
  const hint = `Tags&lt;span&gt;${hi.length ? `Standout: ${names(hi)}` : "No standout tag"}${cav.length ? `. Caveats: ${names(cav)}` : ""}&lt;/span&gt;`;
  return `<span class="mbc" data-hint="${hint}" role="img" aria-label="Tags: ${hi.length ? names(hi) : "none standing out"}${cav.length ? `; caveats: ${names(cav)}` : ""}">${S.index.barcode.groups.map(g =>
    `<span class="mbg">${C.map((c, i) => c.group !== g.name ? "" : `<i class="k-${c.kind} ${st[i] === "-" ? "na" : "s" + st[i]}${isExtra(c) ? " x" : ""}"></i>`).join("")}</span>`).join("")}</span>`;
}
function tagsSection(fd) {
  // per barcode cell, how many of this function's features show it; a one-line summary, with the table behind it
  if (!bcCells().length) return "";
  const C = bcCells(), nF = fd.features.length, scored = fd.features.filter(f => f.bar).length;
  const why = `scored with an earlier pyhctsa version, and ${scored ? "the others are" : "these features are"} new or have changed since`;
  if (!scored) return `<section><h2>Tags</h2><p class="muted" style="max-width:75ch">None of this function's features has tags yet: the tags were ${why}. They return with the next scoring run.</p></section>`;
  const stat = C.map((c, i) => { const v = fd.features.map(f => f.bar?.[i]).filter(x => x && x[2] >= 0);
    return { c, n: v.length, n2: v.filter(x => x[2] === 2).length, n1: v.filter(x => x[2] >= 1).length }; }).filter(x => x.n);
  const say = x => `<a href="#/tag/${x.c.tags[0]}">${esc(x.c.label)}</a> <span class="muted">${x.n2} of ${x.n}</span>`;
  const top = kind => stat.filter(x => x.c.kind === kind && !isExtra(x.c) && x.n2).sort((a, b) => b.n2 / b.n - a.n2 / a.n).slice(0, 5).map(say).join(" · ");
  const rows = stat.map(x => `<tr class="${x.n1 ? "" : "dim"}"><td><span class="k-${x.c.kind} tsw">${tagSvg(x.c.svg)}</span>${esc(x.c.label)} <span class="muted">${esc(x.c.group.toLowerCase())}${isExtra(x.c) ? ", experimental" : ""}</span></td>
      <td class="num">${x.c.how === "earned" ? x.n2 : x.n1}</td><td class="num">${x.c.how === "earned" ? "" : x.n2}</td><td class="num hide-sm">${x.n}</td></tr>`).join("");
  return `<section><h2>Tags</h2>
    <p class="about tagsum">${top("strength") ? `<b>Stand out on</b> ${top("strength")}` : "No core tag stands out for this function's features."}${top("caveat") ? `<br><b>Strong caveats</b> ${top("caveat")}` : ""}</p>
    <p class="muted" style="margin:0 0 8px;max-width:85ch">Counts of this function's features, from tests on datasets built for each tag (not the 1000×1000 series).${scored < nF ? ` ${nF - scored} of its ${nF} features are not scored: the tags were ${why}.` : ""} Use <em>Tag</em> below to color the features by one tag.</p>
    <details class="bcdet"><summary>All tags for this function</summary>
    <table class="ftable ttable"><thead><tr><th>Tag</th><th class="num">Earned, or above chance</th><th class="num">Standout</th><th class="num hide-sm">Scored</th></tr></thead><tbody>${rows}</tbody></table></details></section>`;
}
const ROLE_TITLE = { method: "Method", "see also": "See also", code: "Code and software" };
function refList(refs) {
  return Object.keys(ROLE_TITLE).filter(r => refs.some(e => e.role === r)).map(r => `<div class="refs"><h3>${ROLE_TITLE[r]}</h3><ol>${refs.filter(e => e.role === r).map(e => {
    const who = e.authors ? `${esc(e.authors)}${e.year ? ` (${e.year})` : ""}. ` : e.year ? `(${e.year}) ` : "";
    const q = encodeURIComponent([e.title, e.authors, e.year].filter(Boolean).join(" "));
    const links = [e.doi && `<a href="https://doi.org/${esc(e.doi)}" target="_blank" rel="noopener">doi:${esc(e.doi)}</a>`,
      e.url && `<a href="${esc(e.url)}" target="_blank" rel="noopener">link ↗</a>`,
      !e.doi && !e.url && r !== "code" && `<a href="https://scholar.google.com/scholar?q=${q}" target="_blank" rel="noopener">search ↗</a>`].filter(Boolean).join(" · ");
    const review = REVIEW ? [e.partial && `<span class="rv">short-form citation in the docstring</span>`, e.added && `<span class="rv">added: ${esc(e.added)}</span>`,
      e.check && `<span class="rv warn">check: ${esc(e.check)}</span>`].filter(Boolean).join("") : "";
    return `<li>${who}${e.title ? `<span class="rt">${esc(e.title)}</span>. ` : ""}${e.venue ? `<i>${esc(e.venue)}</i>. ` : ""}${links}${review}</li>`;
  }).join("")}</ol></div>`).join("");
}
function callGrid(fd, ai) {
  const byId = new Map(fd.features.map(f => [f.id, f]));
  const single = fd.fields.length === 1;
  const head = `<tr><th class="ph">Label</th>${ai.vary.map((a, k) => `<th class="pa${k === ai.vary.length - 1 ? " lastp" : ""}">${esc(a.name)}</th>`).join("")}
    ${fd.fields.map(f => `<th class="fld${single ? " wide" : ""}" title="${esc(f || "(single output)")}"><div>${esc(f || "value")}</div></th>`).join("")}${single && bcCells().length ? '<th class="ph">Tags</th>' : ""}</tr>`;
  const body = fd.calls.map(c => {
    const byField = new Map(c.features.map(id => [byId.get(id).field, byId.get(id)]));
    return `<tr><th title="${esc(c.code)}">${esc(c.label)}</th>${ai.vary.map((a, k) => `<td class="pv${k === ai.vary.length - 1 ? " lastp" : ""}" title="${esc(a.of(c))}">${esc(a.key === "input" ? a.of(c) : c.args[a.key] ?? "·")}</td>`).join("")}
      ${fd.fields.map(fl => { const f = byField.get(fl);
        return `<td${single ? ' class="wide"' : ""}>${f ? `<button class="cell" data-id="${f.id}" data-name="${esc(f.name)}" aria-label="${esc(f.name)}"></button>` : ""}</td>`; }).join("")}${single && bcCells().length ? `<td>${miniBar(S.byName.get(byField.get(fd.fields[0])?.name)?.bar)}</td>` : ""}</tr>`;
  }).join("");
  return `<table class="cgrid"><thead>${head}</thead><tbody>${body}</tbody></table>`;
}
function colourGrid(fd) {
  document.querySelectorAll("#gcol button").forEach(b => b.setAttribute("aria-pressed", b.dataset.c === gState.color));
  const byId = new Map(fd.features.map(f => [f.id, f])), mode = gState.color;
  const tc = bcCells()[gState.tag];
  if ($("#gtag")) { $("#gtag").hidden = mode !== "tag"; $("#gtag").value = gState.tag; }
  const tagFill = (c, v) => !v ? "" : v[2] === 0 ? "var(--surface)" : `var(--tg-${c.kind === "caveat" ? "c" : "s"}${v[2]})`;
  // redundancy: clusters (|ρ| ≥ near_dup) with two or more members in this function share a colour; singletons stay plain
  const cnt = new Map();
  for (const f of fd.features) if (f.cl) cnt.set(f.cl[S.index.near_dup], (cnt.get(f.cl[S.index.near_dup]) || 0) + 1);
  const shared = [...cnt].filter(([, n]) => n > 1).map(([k]) => k), idx = new Map(shared.map((k, i) => [k, i]));
  // median value: ranked within each output field, across settings
  const rankIn = new Map();
  for (const fl of fd.fields) {
    const fs = fd.features.filter(f => f.field === fl && f.stats).sort((a, b) => a.stats.median - b.stats.median);
    fs.forEach((f, i) => rankIn.set(f.id, fs.length > 1 ? i / (fs.length - 1) : .5));
  }
  const n = S.index.corpus.n, good = isDark() ? oklch(.45, .08, 150) : oklch(.82, .09, 150), some = isDark() ? oklch(.5, .12, 70) : oklch(.82, .12, 70);
  document.querySelectorAll(".cgrid .cell").forEach(el => {
    const f = byId.get(+el.dataset.id), bad = n - (f.v ? f.v.filter(v => v != null).length : 0);
    el.classList.toggle("bad", !f.stats);
    el.classList.toggle("err", !!f.q.error);
    let c = "", note = "";
    if (mode === "redundancy" && f.clean) {
      const k = f.cl[S.index.near_dup];
      c = idx.has(k) ? clusterColour(idx.get(k)) : "";
      note = idx.has(k) ? `in a group of ${cnt.get(k)} near-duplicates here` : "distinct within this function";
    } else if (mode === "median" && f.stats) {
      const t = rankIn.get(f.id); c = isDark() ? oklch(.3 + .5 * t, .1, 250) : oklch(.93 - .5 * t, .1, 250);
      note = `median ${fmt(f.stats.median)}`;
    } else if (mode === "quality") {
      c = bad === 0 ? good : bad < n ? some : "";
      note = `defined on ${n - bad} of ${n} series`;
    } else if (mode === "tag") {
      const v = f.bar?.[gState.tag];
      c = tagFill(tc, v);
      note = `${esc(tc.label)}: ${bcVerdict(tc, v).toLowerCase()}${v ? ` (${v[0].toFixed(2)})` : ""}`;
    }
    el.style.setProperty("--c", c || "var(--na)");
    el.dataset.tip = `${featText(f)}${f.d ? `<span class="tipd">${rich(f.d)}</span>` : ""}<span>${esc(f.name)} · ${note}${f.q.error ? ` · errors on ${f.q.error}` : ""}</span>`;
  });
  const L = {
    redundancy: `<span><i class="cell" style="--c:${clusterColour(0)}"></i><i class="cell" style="--c:${clusterColour(1)}"></i>same color = near-duplicates (|ρ| ≥ ${S.index.near_dup} across the 1000 series)</span><span><i class="cell"></i>distinct within this function</span>`,
    median: `<span>light → dark: lowest → highest median, ranked within each output</span>`,
    quality: `<span><i class="cell" style="--c:${good}"></i>all 1000 series</span><span><i class="cell" style="--c:${some}"></i>some series undefined</span>`,
    tag: tc ? [0, 1, 2].map(k => `<span><i class="cell" style="--c:${tagFill(tc, [0, 0, k])}"></i>${BC_WORD[tc.kind][k].toLowerCase()}</span>`).join("")
      + `<span><a href="#/tag/${tc.tags[0]}">about ${esc(tc.label.toLowerCase())}</a></span>` : "",
  }[mode];
  $("#glegend").innerHTML = L + `<span><i class="cell bad"></i>undefined on too many series to show</span>`;
}

// ---------- feature dialog ----------
let modalFn = null, modalFeat = null;
// traces: "move" slides a 200-sample window through each series (default, unless the viewer asks for reduced motion),
// "first" shows the first 200 samples, "full" all 1000
const rainState = { x: "value", view: matchMedia("(prefers-reduced-motion: reduce)").matches ? "first" : "move" };
const WIN = 200, SWEEP_MS = 16000, HOLD_MS = 1200;  // one pass through the series, then a pause before it restarts
let annRAF = 0;
const stopAnn = () => { cancelAnimationFrame(annRAF); annRAF = 0; };
// The series picked out below the raincloud: the 4 lowest, 3 at the quartiles and median, the 4 highest, numbered in value order
function annotated(f) {
  const ok = f.v.map((v, i) => [v, i]).filter(([v]) => v != null).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const n = ok.length, pick = [0, 1, 2, 3, Math.round(.25 * (n - 1)), Math.round(.5 * (n - 1)), Math.round(.75 * (n - 1)), n - 4, n - 3, n - 2, n - 1];
  const idx = [...new Set(pick.filter(k => k >= 0 && k < n))];
  return idx.map((k, j) => ({ no: j + 1, i: ok[k][1], v: ok[k][0], q: k / Math.max(1, n - 1), group: j < 4 ? "lo" : j < 7 ? "mid" : "hi" }));
}
async function openFeature(fd, name) {
  const f = fd.features.find(x => x.name === name);
  if (!f) return;
  modalFn = fd; modalFeat = f;
  const call = fd.calls.find(c => c.label === f.call), cat = catOf(fd.id);
  $("#m-kicker").innerHTML = `${cat ? catBadge(cat.key, true) : ""}<a href="${fnLink(fd.id)}">${fnName(fd.id)}</a> › setting <code>${esc(call.label)}</code>${f.field ? ` › output <code>${esc(f.field)}</code>` : ""}`;
  $("#m-title").innerHTML = featLabel(f, { info: false });
  $("#m-sub").innerHTML = f.d ? rich(f.d) : "";
  const n = S.index.corpus.n, nok = f.v ? f.v.filter(v => v != null).length : 0;
  const qtxt = Object.entries(f.q).map(([k, v]) => `${v} ${k}`).join(", ");
  const kv = [["pyhctsa name", `<code>${esc(f.name)}</code> <span class="muted">(column ${f.id})</span>`],
    ["Call", `<code>${esc(call.code)}</code>${call.input !== "z" ? `<div class="muted">on the ${esc(S.index.inputs[call.input] || call.input)}</div>` : ""}`]];
  if (f.stats) kv.push(["Median [IQR]", `${fmt(f.stats.median)} [${fmt(f.stats.q1)}, ${fmt(f.stats.q3)}]`], ["Range", `${fmt(f.stats.min)} to ${fmt(f.stats.max)}`], ["Distinct values", nfmt(f.stats.distinct)]);
  kv.push(["Defined on", `${nok} of ${n} series${qtxt ? ` (${esc(qtxt)})` : ""}`]);
  const body = $("#m-body");
  body.innerHTML = `${bcBlock(f)}<div class="m-row">
      <div>${f.v ? `<div class="gridctl" style="margin:0 0 6px"><span>Values on the 1000×1000 series, one dot per series</span><span class="seg" id="sx"><button data-x="value">Value</button><button data-x="rank">Rank</button></span></div>
        <div class="rain"><canvas id="m-rain" aria-label="Distribution of the feature's values over the 1000 series"></canvas><div class="axis" id="m-axis"></div></div>
        <div class="clslegend" id="m-cls"></div>` : '<p class="warnbox">This feature is undefined on too many series to show its distribution.</p>'}</div>
      <div><dl class="kv">${kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>
        ${!f.clean && f.stats ? '<p class="warnbox" style="margin-top:12px">Not defined (or constant) on every series, so it is left out of the neighbors, the redundancy groups and the map.</p>' : ""}
        <div id="m-cluster" style="margin-top:14px"></div></div>
    </div>
    ${f.v ? `<div><div class="gridctl" style="margin:0 0 8px"><h3 class="lbl" style="margin:0">Series across the range</h3>
        <span class="seg" id="snip"><button data-view="move">Moving window</button><button data-view="first">First 200</button><button data-view="full">All 1000</button></span>
        <span class="muted mono" id="m-win"></span></div>
      <div id="m-ann"></div></div>` : ""}
    ${f.nb ? `<div>${h3("Most similar features (|Spearman ρ| across the 1000 series)")}
      <table class="nbrs"><tbody>${f.nb.map(([id, r]) => { const g = S.byId.get(id);
        return `<tr><td><a href="${fnLink(g.fn, g.name)}">${featLabel(g, { info: false })}</a>${infoHint(g)}${g.d ? `<div class="nd">${rich(g.d)}</div>` : ""}</td><td>${g.fn === fd.id ? '<span class="same">same function</span>' : ""}</td><td class="r">${r > 0 ? "+" : "−"}${Math.abs(r).toFixed(3)}</td></tr>`; }).join("")}</tbody></table></div>` : ""}`;
  wireBarcode(f);
  if (!$("#modal").open) { $("#modal").showModal(); $("#modal").focus(); }  // focus the dialog, not its first link
  $("#modal").scrollTop = 0;
  if (f.clean) {
    const members = S.clusterOf.get(S.byId.get(f.id).cl) || [];
    const others = members.filter(id => id !== f.id);
    $("#m-cluster").innerHTML = others.length
      ? `<p class="muted" style="margin:0 0 6px">One of ${members.length} features that merge at |ρ| ≥ ${S.index.near_dup}${f.rep.includes(S.index.near_dup) ? ", and its representative" : ""}:</p>
         <div class="chips">${others.slice(0, 16).map(id => { const g = S.byId.get(id); return `<a class="chip fchip" href="${fnLink(g.fn, g.name)}" data-hint="pyhctsa feature name&lt;span&gt;${esc(g.name)}&lt;/span&gt;">${featLabel(g, { info: false })}</a>`; }).join("")}${others.length > 16 ? `<span class="muted">+${others.length - 16} more</span>` : ""}</div>`
      : `<p class="muted" style="margin:0">No other feature correlates with it at |ρ| ≥ ${S.index.near_dup} on average-linkage grouping: distinctive on this collection.</p>`;
  }
  if (f.v) {
    const sd = await seriesData();
    if (modalFeat !== f) return;
    const ann = annotated(f);
    const sx = $("#sx"), sn = $("#snip");
    const draw = () => { sx.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.x === rainState.x)); drawRain(f, sd, ann); };
    const drawAnn = () => { sn.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === rainState.view)); renderAnnotated(f, sd, ann); };
    sx.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { rainState.x = b.dataset.x; draw(); } });
    sn.addEventListener("click", e => { const b = e.target.closest("button"); if (b) { rainState.view = b.dataset.view; drawAnn(); } });
    const present = new Set(f.v.map((v, i) => v == null ? null : sd.rows[i][1]));
    $("#m-cls").innerHTML = Object.entries(sd.classes).sort((a, b) => a[1].letter.localeCompare(b[1].letter)).filter(([k]) => present.has(k))
      .map(([k, c]) => `<span title="${esc(c.name)}"><i style="background:${classDot(c.letter)}"></i>${k}</span>`).join("");
    draw(); drawAnn();
  }
}
function renderAnnotated(f, sd, ann) {
  const grp = { lo: "Lowest values", mid: "Middle: 25th, 50th and 75th percentiles", hi: "Highest values" };
  $("#m-ann").innerHTML = Object.entries(grp).map(([g, t]) => `<div class="ext-h">${t}</div><div class="ext ${g}">${ann.filter(a => a.group === g).map(a => { const [id, cls, fam] = sd.rows[a.i];
    return `<a href="${s1000URL(cls, id)}" target="_blank" rel="noopener" title="${esc(id)}: open on 1000×1000"><span class="no">${a.no}</span><canvas data-i="${a.i}"></canvas><b>${esc(fam)}</b><span>${esc(cls)} · ${fmt(a.v)}</span></a>`; }).join("")}</div>`).join("");
  stopAnn();
  const cvs = [...$("#m-ann").querySelectorAll("canvas")].map(cv => { const i = +cv.dataset.i;
    return { cv, x: sd.x[i], color: classDot(sd.classes[sd.rows[i][1]]?.letter || "A") }; });
  if (rainState.view !== "move") {
    for (const c of cvs) trace(c.cv, rainState.view === "full" ? c.x : c.x.slice(0, WIN), c.color);
    $("#m-win").textContent = rainState.view === "full" ? "samples 1–1000" : `samples 1–${WIN}`;
    return;
  }
  // moving window: every trace shows the same 200 samples, sliding from the start to the end of the series; each keeps
  // the y-range of its whole series, so changes in amplitude along the series stay visible
  for (const c of cvs) { [c.g, c.W, c.H] = fit(c.cv); c.lo = Math.min(...c.x); c.hi = Math.max(...c.x); if (!(c.hi > c.lo)) { c.lo -= 1; c.hi += 1; } }
  const n = cvs.length ? cvs[0].x.length : 0, span = n - WIN, t0 = performance.now();
  let lastA = -1;
  const frame = now => {
    if (!$("#m-ann")?.isConnected || !$("#modal").open) { stopAnn(); return; }
    const t = (now - t0) % (SWEEP_MS + HOLD_MS), a = Math.round(Math.min(1, t / SWEEP_MS) * span);
    if (a !== lastA) {
      lastA = a;
      for (const c of cvs) {
        const { g, W, H, lo, hi } = c;
        g.clearRect(0, 0, W, H); g.strokeStyle = c.color; g.lineWidth = 1.3; g.lineJoin = "round"; g.beginPath();
        for (let k = 0; k < WIN; k++) { const X = k / (WIN - 1) * (W - 1), Y = 2 + (1 - (c.x[a + k] - lo) / (hi - lo)) * (H - 4); k ? g.lineTo(X, Y) : g.moveTo(X, Y); }
        g.stroke();
        g.fillStyle = css("--ink-3"); g.fillRect(a / n * W, H - 1.5, WIN / n * W, 1.5);  // where the window sits in the series
      }
      $("#m-win").textContent = `samples ${a + 1}–${a + WIN}`;
    }
    annRAF = requestAnimationFrame(frame);
  };
  annRAF = requestAnimationFrame(frame);
}
// Raincloud: a density "cloud" above the "rain" of one dot per series (coloured by its 1000×1000 class), with the numbered
// annotated series marked on a lane below. Value axis: the 0.5–99.5% range (points beyond drawn at the edges), or rank.
function drawRain(f, sd, ann) {
  const cv = $("#m-rain"); if (!cv) return;
  const [g, W, H] = fit(cv), padL = 10, padR = 10, cloudTop = 8, base = 96, rainTop = 106, rainBot = H - 44, laneY = H - 12;
  const ok = f.v.map((v, i) => [v, i]).filter(([v]) => v != null);
  const rank = new Map(); ok.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([, i], k) => rank.set(i, k));
  let lo, hi, X;
  if (rainState.x === "rank") {
    X = (v, i) => padL + rank.get(i) / Math.max(1, ok.length - 1) * (W - padL - padR);
    $("#m-axis").innerHTML = `<span>lowest</span><span>rank among the ${ok.length} series</span><span>highest</span>`;
  } else {
    lo = f.hist ? f.hist.lo : f.stats.min; hi = f.hist ? f.hist.hi : f.stats.max; if (!(hi > lo)) { lo -= 1; hi += 1; }
    X = v => padL + (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * (W - padL - padR);
    const clipped = f.hist ? f.hist.below + f.hist.above : 0;
    $("#m-axis").innerHTML = `<span>${fmt(lo)}</span><span>${clipped ? `${clipped} beyond the 0.5–99.5% range, drawn at the edges` : ""}</span><span>${fmt(hi)}</span>`;
  }
  const ink3 = css("--ink-3"), ink = css("--ink");
  // cloud: a Gaussian kernel density of the drawn positions (flat by construction on the rank axis, so drawn only for values)
  const xs = ok.map(([v, i]) => X(v, i));
  if (rainState.x === "value") {
    const m = xs.reduce((a, b) => a + b, 0) / xs.length, sd0 = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) || 1;
    const bw = Math.max(2, 1.06 * sd0 * xs.length ** -0.2 * .6), N = 160, dens = new Float64Array(N + 1);
    for (let k = 0; k <= N; k++) { const px = padL + k / N * (W - padL - padR); let s = 0; for (const x of xs) s += Math.exp(-.5 * ((px - x) / bw) ** 2); dens[k] = s; }
    const dmax = Math.max(...dens);
    g.beginPath(); g.moveTo(padL, base);
    for (let k = 0; k <= N; k++) g.lineTo(padL + k / N * (W - padL - padR), base - dens[k] / dmax * (base - cloudTop));
    g.lineTo(W - padR, base); g.closePath();
    g.fillStyle = isDark() ? "rgba(230,237,243,.10)" : "rgba(22,21,15,.07)"; g.fill();
    g.strokeStyle = ink3; g.lineWidth = 1.2; g.stroke();
  }
  // box: IQR bar and median tick between cloud and rain
  const q = p => { const sorted = ok.slice().sort((a, b) => a[0] - b[0]); const [v, i] = sorted[Math.round(p * (sorted.length - 1))]; return X(v, i); };
  g.strokeStyle = ink3; g.lineWidth = 3; g.beginPath(); g.moveTo(q(.25), base + 5); g.lineTo(q(.75), base + 5); g.stroke();
  g.lineWidth = 1; g.beginPath(); g.moveTo(q(.025), base + 5); g.lineTo(q(.975), base + 5); g.stroke();
  g.fillStyle = ink; g.fillRect(q(.5) - 1, base + 1, 2, 8);
  // rain
  const pts = [];
  for (const [v, i] of ok) {
    const jit = ((i * 2654435761) % 1000) / 1000, x = X(v, i), y = rainTop + jit * (rainBot - rainTop);
    g.fillStyle = classDot(sd.classes[sd.rows[i][1]]?.letter || "A"); g.globalAlpha = .75;
    g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill();
    pts.push([x, y, i]);
  }
  g.globalAlpha = 1;
  // annotated series: ring the dot, and number it on a lane below; badges are spread along the lane (at least 20 px apart,
  // inside the plot) with a leader line back to the dot, so series bunched at either end stay readable
  const at = new Map(pts.map(p => [p[2], p])), marks = ann.map(a => ({ a, p: at.get(a.i) })).filter(m => m.p);
  const gap = 20, lx = marks.map(m => m.p[0]);
  for (let k = 0; k < lx.length; k++) lx[k] = Math.max(lx[k], k ? lx[k - 1] + gap : padL + 7);
  lx[lx.length - 1] = Math.min(lx[lx.length - 1], W - padR - 7);
  for (let k = lx.length - 2; k >= 0; k--) lx[k] = Math.min(lx[k], lx[k + 1] - gap);
  g.font = `600 10px ${css("--mono")}`; g.textAlign = "center"; g.textBaseline = "middle";
  marks.forEach(({ a, p }, k) => {
    g.strokeStyle = ink; g.lineWidth = 1.6; g.beginPath(); g.arc(p[0], p[1], 5, 0, 7); g.stroke();
    g.globalAlpha = .45; g.lineWidth = 1; g.beginPath(); g.moveTo(p[0], p[1] + 5); g.lineTo(p[0], laneY - 14); g.lineTo(lx[k], laneY - 7); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = ink; g.beginPath(); g.arc(lx[k], laneY, 7, 0, 7); g.fill();
    g.fillStyle = css("--bg"); g.fillText(String(a.no), lx[k], laneY + .5);
  });
  const near = e => { const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top; let best = null, bd = 64;
    for (const p of pts) { const d = (p[0] - mx) ** 2 + (p[1] - my) ** 2; if (d < bd) { bd = d; best = p; } } return best; };
  cv.onmousemove = e => { const p = near(e); cv.style.cursor = p ? "pointer" : "default";
    tip(e, p && `${esc(sd.rows[p[2]][0])}<span>${esc(sd.rows[p[2]][2])} · value ${fmt(f.v[p[2]])} · rank ${rank.get(p[2]) + 1} of ${ok.length}</span>`); };
  cv.onmouseleave = () => tip(null);
  cv.onclick = e => { const p = near(e); if (p) open(s1000URL(sd.rows[p[2]][1], sd.rows[p[2]][0]), "_blank", "noopener"); };
}
function closeModal(nav = true) {
  stopAnn();
  if ($("#modal").open) $("#modal").close();
  tip(null);
  if (nav && modalFn && location.hash.split("/").length > 3) location.hash = fnLink(modalFn.id);
  modalFeat = null;
}
function stepModal(d) {
  if (!modalFn || !modalFeat) return;
  const fs = modalFn.features, k = fs.indexOf(modalFeat);
  const g = fs[(k + d + fs.length) % fs.length];
  location.hash = fnLink(modalFn.id, g.name);
}
function wireModal() {
  $("#m-close").onclick = () => closeModal();
  $("#m-prev").onclick = () => stepModal(-1);
  $("#m-next").onclick = () => stepModal(1);
  $("#modal").addEventListener("cancel", e => { e.preventDefault(); closeModal(); });
  $("#modal").addEventListener("click", e => { if (e.target === $("#modal")) closeModal(); });
  addEventListener("keydown", e => { if (!$("#modal").open || e.target.tagName === "INPUT") return;
    if (e.key === "ArrowLeft") stepModal(-1); if (e.key === "ArrowRight") stepModal(1); });
}

// ---------- map ----------
// Eight categories are too many to tell apart as colours in one scatter, so the main map highlights one category (or one
// function) at a time, and small multiples, one per category, show where each sits.
const mapState = { kind: "tsne", cat: "", fn: "", tag: -1 };
function viewMap(fn) {
  setNav("map");
  if (fn) { mapState.fn = fn; mapState.cat = ""; }
  const fns = Object.keys(S.index.functions).sort((a, b) => S.index.functions[a].name.localeCompare(S.index.functions[b].name));
  $("#view").innerHTML = `<div class="page-h"><h1>Map of the features</h1></div>
    <p class="sub">Each dot is one of the ${nfmt(S.index.counts.clean)} features defined on all 1000 series, placed so that features that order the series alike (high |Spearman ρ|) sit together. Pick a category below, or a function, to highlight it; click a dot to open the feature.</p>
    <div class="mapbar"><span class="seg" id="mk"><button data-k="tsne">t-SNE</button><button data-k="umap">UMAP</button></span>
      <label>Highlight function <select id="mfn"><option value="">(none)</option>${fns.map(f => `<option value="${esc(f)}"${f === mapState.fn ? " selected" : ""}>${esc(S.index.functions[f].name)}</option>`).join("")}</select></label>
      ${bcCells().length ? `<label>Highlight tag <select id="mtag"><option value="-1">(none)</option>${bcCells().map((c, i) => `<option value="${i}"${i === mapState.tag ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label>` : ""}
      <span class="muted" id="mnow"></span></div>
    <div class="mapwrap"><canvas id="map"></canvas></div>
    <div class="mults" id="mults">${S.index.categories.map(c => `<button class="mult k-${c.key}" data-c="${c.key}">${catIcon(c.key, "sm")}<span>${esc(c.name)}</span><canvas></canvas></button>`).join("")}</div>`;
  $("#mk").onclick = e => { const b = e.target.closest("button"); if (b) { mapState.kind = b.dataset.k; drawMap(); } };
  $("#mfn").onchange = e => { mapState.fn = e.target.value; mapState.cat = ""; mapState.tag = -1; if ($("#mtag")) $("#mtag").value = "-1"; drawMap(); };
  if ($("#mtag")) $("#mtag").onchange = e => { mapState.tag = +e.target.value; mapState.fn = ""; mapState.cat = ""; $("#mfn").value = ""; drawMap(); };
  $("#mults").onclick = e => { const b = e.target.closest(".mult"); if (b) { mapState.cat = mapState.cat === b.dataset.c ? "" : b.dataset.c; mapState.fn = ""; $("#mfn").value = ""; mapState.tag = -1; if ($("#mtag")) $("#mtag").value = "-1"; drawMap(); } };
  const cv = $("#map");
  cv.onmousemove = e => { const p = mapNear(e); cv.style.cursor = p ? "pointer" : "crosshair";
    tip(e, p && `${featText(p)}<span>${esc(p.name)}${S.index.functions[p.fn].cat ? " · " + esc(S.cat.get(S.index.functions[p.fn].cat).name) : ""}</span>`); };
  cv.onmouseleave = () => tip(null);
  cv.onclick = e => { const p = mapNear(e); if (p) location.hash = fnLink(p.fn, p.name); };
  drawMap();
}
let mapPts = [];
function mapLayout(W, H, pad) {
  const fs = S.feats.filter(f => f.clean), kx = mapState.kind === "tsne" ? "tx" : "ux", ky = mapState.kind === "tsne" ? "ty" : "uy";
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const f of fs) { x0 = Math.min(x0, f[kx]); x1 = Math.max(x1, f[kx]); y0 = Math.min(y0, f[ky]); y1 = Math.max(y1, f[ky]); }
  const s = Math.min((W - 2 * pad) / (x1 - x0), (H - 2 * pad) / (y1 - y0)), ox = (W - s * (x1 - x0)) / 2, oy = (H - s * (y1 - y0)) / 2;
  return fs.map(f => ({ ...f, cat: S.index.functions[f.fn].cat, x: ox + s * (f[kx] - x0), y: oy + s * (y1 - f[ky]) }));
}
function drawMap() {
  const cv = $("#map"); if (!cv) return;
  document.querySelectorAll("#mk button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === mapState.kind));
  document.querySelectorAll("#mults .mult").forEach(b => b.setAttribute("aria-pressed", b.dataset.c === mapState.cat));
  const [g, W, H] = fit(cv);
  mapPts = mapLayout(W, H, 20);
  const tc = bcCells()[mapState.tag];
  const on = p => tc ? p.bar?.[mapState.tag] === "2" : mapState.fn ? p.fn === mapState.fn : mapState.cat ? p.cat === mapState.cat : false;
  const any = tc || mapState.fn || mapState.cat, base = isDark() ? "rgba(230,237,243,.30)" : "rgba(22,21,15,.28)", faint = isDark() ? "rgba(230,237,243,.10)" : "rgba(22,21,15,.08)";
  const hl = tc ? css(tc.kind === "caveat" ? "--tg-c2" : "--tg-s2") : mapState.cat ? catMark(mapState.cat) : mapState.fn && S.index.functions[mapState.fn].cat ? catMark(S.index.functions[mapState.fn].cat) : css("--ink");
  for (const p of mapPts) if ((!any || !on(p)) && !(tc && (!p.bar || p.bar[mapState.tag] === "-"))) { g.fillStyle = any ? faint : base; g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 7); g.fill(); }
  if (any) for (const p of mapPts) if (on(p)) { g.fillStyle = hl; g.beginPath(); g.arc(p.x, p.y, 3.2, 0, 7); g.fill(); }
  if (mapState.fn) { g.strokeStyle = css("--ink"); g.lineWidth = 1; for (const p of mapPts) if (on(p)) { g.beginPath(); g.arc(p.x, p.y, 4.4, 0, 7); g.stroke(); } }
  const n = mapPts.filter(on).length;
  const nsc = tc ? mapPts.filter(p => p.bar && p.bar[mapState.tag] !== "-").length : 0;
  if (tc) { g.strokeStyle = faint; g.lineWidth = 1; for (const p of mapPts) if (!p.bar || p.bar[mapState.tag] === "-") { g.beginPath(); g.arc(p.x, p.y, 2.2, 0, 7); g.stroke(); } }
  $("#mnow").textContent = tc ? `${tc.label}: ${n} of the ${nfmt(nsc)} scored features on the map ${tc.how === "earned" ? "earn it" : tc.kind === "caveat" ? "have a strong caveat" : "stand out"}${mapPts.length > nsc ? ` (${nfmt(mapPts.length - nsc)} not scored, drawn hollow)` : ""}` : mapState.cat ? `${S.cat.get(mapState.cat).name}: ${n} features` : mapState.fn ? `${S.index.functions[mapState.fn].name}: ${n} features` : "";
  document.querySelectorAll("#mults .mult").forEach(b => {
    const c = b.querySelector("canvas"), [gg, w, h] = fit(c), pts = mapLayout(w, h, 6), k = b.dataset.c, col = catMark(k);
    for (const p of pts) if (p.cat !== k) { gg.fillStyle = faint; gg.fillRect(p.x - .7, p.y - .7, 1.4, 1.4); }
    for (const p of pts) if (p.cat === k) { gg.fillStyle = col; gg.beginPath(); gg.arc(p.x, p.y, 1.5, 0, 7); gg.fill(); }
  });
}
function mapNear(e) {
  const b = $("#map").getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
  let best = null, bd = 49;
  for (const p of mapPts) { const d = (p.x - mx) ** 2 + (p.y - my) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}

// ---------- tags ----------
// A tag is a property a feature can have (it ignores time order, it separates a series from its time reversal, …),
// scored per feature from 0 to 1 on datasets designed for that tag. Tags with a rule are earned or not.
function scoreHist(cv, rows, floor = null, color = css("--accent")) {
  const [g, W, H] = fit(cv), B = 20, n = new Array(B).fill(0);
  for (const r of rows) n[Math.min(B - 1, Math.floor(r[1] * B))]++;
  const mx = Math.sqrt(Math.max(...n, 1)), bw = W / B;   // square-root heights, so a few features at one end stay visible
  g.fillStyle = color;
  n.forEach((c, i) => { const h = c ? Math.max(1.5, Math.sqrt(c) / mx * (H - 2)) : 0; g.fillRect(i * bw + 1, H - h, bw - 2, h); });
  if (floor != null) { g.fillStyle = css("--ink-2"); g.fillRect(Math.round(floor * W) - .5, 0, 1, H); }   // the tag's chance floor
}
const tagGroup = key => bcCells().find(c => c.tags.includes(key))?.group || "";
const tagFlagged = (t, v) => t.floor == null ? null : t.below ? v < t.floor : v >= t.floor;
// a tag on the explainer page: icon, name, how it is scored, the explanation, its score histogram, a link
function tagCard(t) {
  const kind = bcCells().find(c => c.tags.includes(t.key))?.kind || "strength";
  const status = t.earned != null ? `earned by ${nfmt(t.earned)} feature${t.earned === 1 ? "" : "s"}${t.earned_then != null && t.earned_then !== t.earned ? ` (${nfmt(t.earned_then)} when scored)` : ""}` : t.invar ? `graded · invariant at ${t.floor} or more` : t.below ? `graded · dependent below ${t.floor}` : `graded · chance floor ${t.floor}`;
  return `<article class="tcard2" id="tag-${t.key}"><div class="tch"><span class="k-${kind} tci">${tagSvg(t.svg, "lg")}</span>
      <div><h3><a href="#/tag/${t.key}">${esc(t.name)}</a></h3><span class="n">${status}</span></div></div>
    ${t.tier === "extra" && t.tier_note ? `<p class="tnote"><b>Why experimental.</b> ${esc(t.tier_note)}</p>` : ""}
    <p class="about">${esc(t.explanation || t.description)}</p>
    <div class="tcf"><canvas data-tag="${t.key}" aria-label="Histogram of all features' scores on ${esc(t.name)}"></canvas>
      <a href="#/tag/${t.key}">All features →</a></div></article>`;
}
// how to read a barcode: one cell per state
function bcLegend() {
  const cell = (cls, label, svg = "") => `<span class="bclg"><span class="bcell ${cls}" aria-hidden="true">${svg}</span>${label}</span>`;
  const ic = bcCells().find(c => c.key === "timescale")?.svg || "", cv = bcCells().find(c => c.key === "length-dependent")?.svg || "";
  return `<div class="bclegend">${cell("k-strength s0", "not detected", ic)}${cell("k-strength s1", "above chance", ic)}${cell("k-strength s2", "standout, or earned", ic)}
    ${cell("k-caveat s1", "caveat above chance", cv)}${cell("k-caveat s2", "strong caveat", cv)}${cell("k-strength s2 x", "experimental tag", ic)}${cell("na", "not scored", ic)}</div>`;
}
function viewTags() {
  setNav("tags");
  const seen = new Set(), order = bcCells().flatMap(c => c.tags).filter(k => !seen.has(k) && seen.add(k)).map(k => S.tagOf.get(k)).filter(Boolean);
  const core = order.filter(t => t.tier !== "extra"), extra = order.filter(t => t.tier === "extra");
  const groupOf = t => bcCells().find(c => c.tags.includes(t.key))?.group;
  $("#view").innerHTML = `<div class="prose wide"><div class="page-h"><h1>Tags</h1></div>
    <p class="lede">A tag is a property a feature can have: what it ignores, what it tracks, what it detects, which changes over time it responds to, and what it depends on that it should not.
      Each tag is tested on datasets built for that property, separate from the 1000×1000 collection, and features are scored from 0 to 1.</p>
    <p>Some tags are <b>earned</b> or not by a rule. The others are <b>graded</b>: a score counts as above chance when a feature unrelated to the property would reach it only 0.1% of the time on the tag's datasets, and as a standout when it is also in the top 15% of features.
      Above chance is not the same as specific: a feature can track several properties at once, so read a feature's tags together.</p>
    <p><a class="btn" href="#/find">Find features by their tags →</a></p>
    ${S.index.tags_stale ? `<p class="tnote">The tags were last scored with pyhctsa ${esc(S.index.tags_at)}. ${nfmt(S.index.tags_stale)} of the ${nfmt(S.index.counts.features)} features on this site are new or have changed since, and show no tags until the next scoring run. A feature keeps its tags when its values on the 1000×1000 series are unchanged, or changed so little that it orders the series the same (rank correlation of at least ${S.index.tags_carry_rho}).</p>` : ""}
    <h2 class="sect">Reading a feature's barcode</h2>
    <p>Each feature's page shows its tags as a barcode, one cell per tag, grouped as below. Hover over a cell for its score, or click it for the full explanation. Spread and level dependence share one cell, raw units, and sampling-rate invariance is shown as a dependence: low invariance makes a caveat.</p>
    ${bcLegend()}
    ${S.index.barcode.groups.map(g => { const ts = core.filter(t => groupOf(t) === g.name); return ts.length ? `<h2 class="sect">${esc(g.name)}</h2><p class="muted" style="margin:-6px 0 14px">${esc(g.blurb)}</p>
      <div class="tgrid">${ts.map(tagCard).join("")}</div>` : ""; }).join("")}
    ${extra.length ? `<h2 class="sect">Experimental tags</h2><p class="muted" style="margin:-6px 0 14px">These ${extra.length} tags are scored and shown, faded, on every barcode, but their datasets or results are not yet reliable enough to highlight. Each says why.</p>
      <div class="tgrid">${extra.map(t => tagCard(t).replace('<span class="n">', `<span class="n">${esc(groupOf(t).toLowerCase())} · `)).join("")}</div>` : ""}</div>`;
  document.querySelectorAll(".tcard2 canvas").forEach(cv => tagData(cv.dataset.tag).then(rows => cv.isConnected && scoreHist(cv, rows, S.tagOf.get(cv.dataset.tag).floor), () => {}));
}
// ---------- find features by their tags ----------
// Each barcode cell can be required (the feature stands out on it, or earns it) or excluded (not detected). The choice
// lives in the address, #/find/timescale+,length-dependent-, so a search can be shared.
const findState = { show: 100 };
function parseFind(spec) {
  const want = new Map();
  for (const part of (spec || "").replace(/^~/, "").split(",")) { const m = part.match(/^(.+)([+-])$/); if (m && bcCells().some(c => c.key === m[1])) want.set(m[1], m[2]); }
  return want;
}
const findSpec = (want, loose) => (loose ? "~" : "") + [...want].map(([k, v]) => k + v).join(",");
function viewFind(spec) {
  setNav("tags");
  const C = bcCells(), want = parseFind(spec), loose = (spec || "").startsWith("~");   // loose: above chance is enough
  const need = C.map((c, i) => [i, want.get(c.key)]).filter(([, v]) => v);
  const scoredOn = f => f.bar && need.every(([i]) => f.bar[i] !== "-");
  const hits = need.length ? S.feats.filter(f => scoredOn(f) && need.every(([i, v]) => v === "+" ? (f.bar[i] === "2" || (loose && f.bar[i] === "1")) : f.bar[i] === "0")) : [];
  const unscored = need.length ? S.feats.filter(f => !scoredOn(f)).length : 0;
  const byFn = new Map(); for (const f of hits) byFn.set(f.fn, (byFn.get(f.fn) || 0) + 1);
  const fns = [...byFn].sort((a, b) => b[1] - a[1]);
  hits.sort((a, b) => byFn.get(b.fn) - byFn.get(a.fn) || a.fn.localeCompare(b.fn) || a.id - b.id);
  const names = (v, earned) => listJoin(C.filter(c => want.get(c.key) === v && (c.how === "earned") === earned).map(c => `<b>${esc(c.label)}</b>`));
  const clauses = [names("+", true) && `earn ${names("+", true)}`, names("+", false) && `${loose ? "are above chance on" : "stand out on"} ${names("+", false)}`,
    names("-", true) && `do not earn ${names("-", true)}`, names("-", false) && `are below the chance floor on ${names("-", false)}`].filter(Boolean);
  const said = need.length ? `${nfmt(hits.length)} feature${hits.length === 1 ? "" : "s"} from ${fns.length} function${fns.length === 1 ? "" : "s"} ${listJoin(clauses)}.${unscored ? ` ${nfmt(unscored)} features are not scored on ${need.length > 1 ? "all of these tags" : "this tag"} and are left out.` : ""}`
    : "Choose one or more tags. Click a tag once to require it, and again to exclude it.";
  const shown = hits.slice(0, findState.show);
  $("#view").innerHTML = `<div class="crumbs"><a href="#/tags">Tags</a> ›</div>
    <div class="page-h"><h1>Find features by their tags</h1></div>
    <p class="sub">Require a tag to keep features that stand out on it (or earn it); exclude a tag to keep features that are below its chance floor (or do not earn it). Faded tags are experimental.</p>
    <div class="findbar">${S.index.barcode.groups.map(g => { const cs = C.filter(c => c.group === g.name);
      return cs.length ? `<div class="tagrow"><span class="bcgl">${esc(groupLabel(g.name))}</span><div class="chips">${cs.map(c => { const v = want.get(c.key) || "";
        return `<button class="chip tagchip fbtn k-${c.kind}${isExtra(c) ? " x" : ""}" data-k="${c.key}" data-v="${v}" aria-label="${esc(c.label)}: ${v === "+" ? "required" : v === "-" ? "excluded" : "not used"}">${tagSvg(c.svg)}${esc(c.label)}<em>${v === "+" ? "required" : v === "-" ? "excluded" : ""}</em></button>`; }).join("")}</div></div>` : ""; }).join("")}
      <p style="margin:10px 0 0"><label class="muted"><input type="checkbox" id="floose"${loose ? " checked" : ""}> a required graded tag only needs to be above chance, not a standout</label>${need.length ? ' · <a href="#/find">Clear</a>' : ""}</p></div>
    <p class="about findsaid">${said}</p>
    ${fns.length ? `<div class="chips" style="margin:0 0 16px">${fns.slice(0, 14).map(([fn, n]) => `<a class="chip" href="${fnLink(fn)}">${fnName(fn)} <em>${n}</em></a>`).join("")}${fns.length > 14 ? `<span class="muted">+${fns.length - 14} more functions</span>` : ""}</div>` : ""}
    ${hits.length ? `<table class="ftable"><thead><tr><th>Feature</th></tr></thead><tbody>${shown.map(f => `<tr class="link" data-href="${fnLink(f.fn, f.name)}"><td><a href="${fnLink(f.fn, f.name)}">${featLabel(f, { info: false })}</a>${miniBar(f.bar)}${f.d ? `<div class="muted">${rich(f.d)}</div>` : ""}</td></tr>`).join("")}</tbody></table>
      ${hits.length > shown.length ? `<p><button class="btn" id="fmore">Show more</button> <span class="muted">${nfmt(shown.length)} of ${nfmt(hits.length)}</span></p>` : ""}` : ""}`;
  $("#view").onclick = e => {
    const b = e.target.closest(".fbtn");
    if (b) { const k = b.dataset.k, v = want.get(k); v === "+" ? want.set(k, "-") : v === "-" ? want.delete(k) : want.set(k, "+"); findState.show = 100; location.hash = `#/find/${findSpec(want, loose)}`; return; }
    if (e.target.closest("#fmore")) { findState.show += 200; viewFind(spec); return; }
    if (e.target.id === "floose") { location.hash = `#/find/${findSpec(want, e.target.checked)}`; return; }
    const tr = e.target.closest("tr.link"); if (tr && !e.target.closest("a")) location.hash = tr.dataset.href;
  };
}
const tState = { view: "features", show: 100, flagged: true };
function viewTag(key) {
  setNav("tags");
  const t = S.tagOf.get(key);
  if (!t) return viewTags();
  const rest = (t.explanation || "").replace(/^[^.]*\.\s*/, "");   // the explanation's first sentence restates the description
  const stale = S.index.tags_stale ? `<p class="tnote">Scored with an earlier pyhctsa version: ${nfmt(t.n)} of the ${nfmt(t.n_then)} features scored then are unchanged and shown here${t.earned_then != null ? `, ${nfmt(t.earned)} of the ${nfmt(t.earned_then)} that earned the tag` : ""}. Counts quoted in the text below are from the scoring.</p>` : "";
  $("#view").innerHTML = `<div class="crumbs"><a href="#/tags">Tags</a> › <a href="#/tags">${esc(tagGroup(key))}</a> ›</div>
    <div class="page-h"><span class="k-${bcCells().find(c => c.tags.includes(key))?.kind || "strength"} tci">${tagSvg(t.svg, "lg")}</span><h1>${esc(t.name)}</h1>${t.tier === "extra" ? '<span class="rv">experimental</span>' : ""}</div>
    <p class="lede">${esc(t.description)}</p>
    ${t.tier === "extra" && t.tier_note ? `<p class="tnote"><b>Why experimental.</b> ${esc(t.tier_note)}</p>` : ""}
    ${rest ? `<p class="about" style="max-width:75ch">${esc(rest)}</p>` : ""}
    ${stale}
    <div class="fn-top">
      <div class="panel">${h3("Score")}<p class="about">${esc(t.score_meaning)}</p>${t.below ? "" : `${h3("Rule")}<p class="about">${esc(t.rule)}</p>`}
        ${t.floor != null ? `${h3(t.invar ? "Invariance floor" : "Chance floor")}<p class="about">${t.invar ? `A truly invariant feature scores below ${t.floor} only 0.1% of the time, so a score at or above it is shown on the barcode as invariant, and as highly invariant when it is also in the top 15% of reliably scored features. The score is shown only for features whose values differ reliably between the test processes` : t.below ? `A truly invariant feature scores below ${t.floor} only 0.1% of the time, so a lower score is shown on the barcode as a dependence on the sampling rate` : `A feature unrelated to this property scores ${t.floor} or more only 0.1% of the time (simulated on this tag's datasets), so a score at or above it is shown on the barcode as above chance, and as a standout when it is also in the top 15% of features`}.${t.invar ? "" : " Above chance is not the same as specific: a feature can track several properties at once."}</p>` : ""}
        <p class="muted">Scored on datasets built for this tag, not on the 1000×1000 series.</p></div>
      <div><div class="facts"><div><b>${nfmt(t.n)}</b><span>features scored</span></div>${t.unreliable ? `<div><b>${nfmt(t.unreliable)}</b><span>too unreliable to score</span></div>` : ""}${t.earned != null ? `<div><b>${nfmt(t.earned)}</b><span>earn it</span></div>` : ""}</div>
        <div class="thist"><canvas id="thist" aria-label="Histogram of the features' scores"></canvas><div class="axis"><span>0</span><span>score (square-root bar heights)${t.floor != null ? `; line: ${t.invar ? "invariance" : "chance"} floor` : ""}</span><span>1</span></div></div></div>
    </div>
    ${tagEvidence(t)}
    <section><h2>Every feature on this tag</h2><div class="gridctl"><span class="seg" id="tview"><button data-v="features">Features</button><button data-v="functions">Functions</button></span>
      ${t.earned != null || t.floor != null ? `<label class="muted"><input type="checkbox" id="tearned"${tState.flagged ? " checked" : ""}> ${t.earned != null ? "only features that earn it" : t.below ? `only features below ${t.floor}` : t.invar ? `only invariant features (${t.floor} or more)` : `only features above chance (${t.floor} or more)`}</label>` : ""}</div>
      <div id="tlist"><p class="muted">Loading…</p></div></section>`;
  drawExamples(t);
  $("#view").querySelector("#refmore")?.addEventListener("click", e => { e.target.closest("section").classList.add("all"); e.target.remove(); });
  tagData(key).then(rows => {
    if (!$("#tlist")) return;
    scoreHist($("#thist"), rows, t.floor);
    const draw = () => {
      document.querySelectorAll("#tview button").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === tState.view));
      const list = !tState.flagged ? rows : t.earned != null ? rows.filter(r => r[2] === 1) : t.floor != null ? rows.filter(r => tagFlagged(t, r[1])) : rows;
      if (t.below && tState.flagged) list.reverse();   // the strongest dependence first
      $("#tlist").innerHTML = tState.view === "features" ? tagFeatures(list) : tagFunctions(t, rows);
    };
    $("#tview").onclick = e => { const b = e.target.closest("button"); if (b) { tState.view = b.dataset.v; tState.show = 100; draw(); } };
    if ($("#tearned")) $("#tearned").onchange = e => { tState.flagged = e.target.checked; tState.show = 100; draw(); };
    $("#tlist").onclick = e => {
      if (e.target.closest("#tmore")) { tState.show += 200; draw(); return; }
      const tr = e.target.closest("tr.link"); if (tr && !e.target.closest("a")) location.hash = tr.dataset.href;
    };
    draw();
  });
}
// How a tag is tested: example series from its dataset, the dataset's construction, and the reference features chosen
// before scoring (ones expected to show the property, and ones expected not to). From the tagging project's summary.
// a rule clause from the tagging project, in words
const failWord = c => c.replace(/^ratio_(\w+) <= ([\d.]+)/, "more than $2 of its response survives the '$1' control")
  .replace(/^dep_within >= ([\d.]+) x ideal.*/, "its response is under $1 of an ideal estimator's")
  .replace(/^contrast_(\w+) >= ([\d.]+)/, "its contrast on the '$1' set is under $2").replace(/^snr_(\w+) >= .*/, "its signal-to-noise on the '$1' half is too low").replace(/_/g, " ");
const SHARED_Y = new Set(["trend", "mean-drift", "slow-rhythm", "level-shift", "drift-invariant", "trend-invariant"]);
function tagEvidence(t) {
  const e = t.evidence;
  if (!e) return "";
  const ex = e.examples;
  const exHtml = ex ? `<figure class="exfig"><div class="texs">${ex.series.map((s, i) => `<div class="texr"><span class="texl">${esc(s.label)}</span><canvas data-ex="${i}"></canvas><span class="texy" data-exy="${i}"></span></div>`).join("")}</div>
      <figcaption>${esc(ex.caption)}${SHARED_Y.has(t.key) ? " The series share one vertical scale." : " Each series has its own vertical scale; its range is at the right."}</figcaption></figure>` : "";
  const earnedTag = t.earned != null;
  const ref = r => { const f = S.byId.get(r.id);
    return `<tr><td><a href="${fnLink(f.fn, f.name)}">${featLabel(f, { info: false })}</a></td><td class="num">${!earnedTag && r.ok === 0 ? '<span class="muted">–</span>' : `${tagBar(Math.max(0, Math.min(1, r.v)))} ${r.v.toFixed(2)}`}</td>${
      earnedTag ? `<td class="num verd">${r.e === 1 ? earnedMark : r.e === 0 ? `<span class="muted"${r.fails ? ` data-hint="Not earned&lt;span&gt;It misses: ${esc(r.fails.map(failWord).join("; "))}&lt;/span&gt;"` : ""}>not earned${r.fails ? `<br>${r.fails.some(x => /^ratio|^contrast|twin/.test(x)) ? "fails a control" : "response too weak"}` : ""}</span>` : '<span class="muted">–</span>'}</td>`
        : r.rel != null ? `<td class="num">${r.rel.toFixed(2)}${r.ok === 0 ? ' <span class="muted">unreliable</span>' : ""}</td>` : ""}</tr>`; };
  const refTable = (role, title, note) => { const all = e.refs.filter(r => r.role === role), rs = all.filter(r => r.id && S.byId.get(r.id)), gone = all.length - rs.length;
    const head = earnedTag ? "<th>Feature</th><th class=\"num\">Response</th><th class=\"num\">Tag</th>" : rs.some(r => r.rel != null) ? "<th>Feature</th><th class=\"num\">Score</th><th class=\"num\">Reliability</th>" : "";
    return all.length ? `<div><h3 class="lbl">${title} <span class="muted">(${all.length})</span></h3><p class="muted" style="margin:0 0 6px">${note}</p>
      <table class="ftable reft">${head ? `<thead><tr>${head}</tr></thead>` : ""}<tbody>${rs.map((r, i) => ref(r).replace("<tr>", i >= 6 ? '<tr class="more">' : "<tr>")).join("")}</tbody></table>
      ${gone ? `<p class="muted" style="margin:6px 0 0">${rs.length ? "Plus " : ""}${gone} reference feature${gone === 1 ? "" : "s"} that pyhctsa has since renamed, changed or removed.</p>` : ""}</div>` : ""; };
  const how = earnedTag ? " The response column is how strongly the feature follows the change; the tag is earned only when that response does not survive the controls, so a feature can respond strongly and still not earn it."
    : e.refs.some(r => r.rel != null) ? " Reliability is the share of the feature's variation that is systematic; below 0.7 the feature is marked unreliable and its invariance score is not shown, because it means little." : "";
  const nsets = e.sets.length;
  return `<section class="tevid"><h2>How it is tested</h2>
    ${exHtml}
    <p class="about"><b>${nfmt(e.n)} series</b> of ${nfmt(e.T)} samples${nsets > 1 ? `, in ${nsets} sets (${e.sets.map(s => `${esc(s.name)}: ${nfmt(s.n)}`).join(", ")})` : ""}, built for this tag.${e.construction ? ` <span class="tcon">${esc(e.construction)}</span>` : ""}</p>
    ${e.refs.length ? `<div class="refcols">${refTable("oracle", "Features expected to show it", `Chosen before scoring, as a check on the dataset. ${earnedTag ? "Response" : "Score"}: ${esc(e.metric)}.`)}${refTable("negative", "Features expected not to", earnedTag ? "Chosen before scoring: a working dataset does not give these the tag." : "Chosen before scoring: a working dataset scores these low.")}</div>
      <p class="muted" style="max-width:90ch">${how}</p>
      ${e.refs.filter(r => r.role === "oracle").length > 6 || e.refs.filter(r => r.role === "negative").length > 6 ? '<p><button class="btn" id="refmore">Show all reference features</button></p>' : ""}` : ""}
    ${e.public?.length ? `<div class="tfind"><h3 class="lbl">What the test showed${REVIEW && e.public_status !== "reviewed" ? ' <span class="rv">draft</span>' : ""}</h3><ul>${e.public.map(f => `<li>${rich(f).replace(/<code>tag:([a-z-]+)<\/code>/g, (m, k) => S.tagOf.has(k) ? `<a href="#/tag/${k}">${esc(S.tagOf.get(k).name)}</a>` : m)}</li>`).join("")}</ul></div>` : ""}
    ${REVIEW && (e.verdict || e.findings.length) ? `<div class="rvbox"><h3 class="lbl">Review notes <span class="rv">not shown at release</span></h3>
      ${e.verdict ? `<p class="about">Verdict: <b>${esc(e.verdict)}</b></p>` : ""}<ul>${e.findings.map(f => `<li>${esc(f).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")}</li>`).join("")}</ul></div>` : ""}
  </section>`;
}
function drawExamples(t) {
  const ex = t.evidence?.examples;
  if (!ex) return;
  let lo = Infinity, hi = -Infinity;
  if (SHARED_Y.has(t.key)) for (const s of ex.series) for (const v of s.x) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  document.querySelectorAll("canvas[data-ex]").forEach(cv => {
    const s = ex.series[+cv.dataset.ex], x = s.x;
    const a = SHARED_Y.has(t.key) ? lo : Math.min(...x), b = SHARED_Y.has(t.key) ? hi : Math.max(...x);
    const [g, W, H] = fit(cv), r = b > a ? b - a : 1;
    g.strokeStyle = css("--trace"); g.lineWidth = x.length > 400 ? 1 : 1.3; g.lineJoin = "round"; g.beginPath();
    x.forEach((v, i) => { const X = i / (x.length - 1) * (W - 1), Y = 2 + (1 - (v - a) / r) * (H - 4); i ? g.lineTo(X, Y) : g.moveTo(X, Y); });
    g.stroke();
    $(`[data-exy="${cv.dataset.ex}"]`).textContent = `${fmt(Math.min(...x))} to ${fmt(Math.max(...x))}`;
  });
}
function tagFeatures(rows) {
  const shown = rows.slice(0, tState.show);
  return `<table class="ftable"><thead><tr><th class="num">#</th><th>Feature</th><th class="num">Score</th></tr></thead><tbody>${shown.map(([id, v, e], k) => { const f = S.byId.get(id);
    return `<tr class="link" data-href="${fnLink(f.fn, f.name)}"><td class="num">${k + 1}</td><td><a href="${fnLink(f.fn, f.name)}">${featLabel(f, { info: false })}</a>${miniBar(f.bar)}${f.d ? `<div class="muted">${rich(f.d)}</div>` : ""}</td>
      <td class="num">${tagBar(v)} ${v.toFixed(2)}${e === 1 ? earnedMark : ""}</td></tr>`; }).join("")}</tbody></table>
    ${rows.length > shown.length ? `<p><button class="btn" id="tmore">Show more</button> <span class="muted">${nfmt(shown.length)} of ${nfmt(rows.length)}</span></p>` : `<p class="muted">${nfmt(rows.length)} features.</p>`}`;
}
function tagFunctions(t, rows) {
  // functions, by their strongest feature on this tag (or by how many earn it)
  const by = new Map();
  for (const [id, v, e] of rows) { const fn = S.byId.get(id).fn; if (!by.has(fn)) by.set(fn, { fn, sc: [], ne: 0 }); const b = by.get(fn); b.sc.push(v); b.ne += e === 1; }
  const L = [...by.values()].map(b => { b.sc.sort((x, y) => x - y); b.best = b.sc[b.sc.length - 1]; b.med = b.sc[Math.floor((b.sc.length - 1) / 2)]; return b; })
    .filter(b => t.earned == null || !tState.flagged || b.ne > 0)
    .sort((a, b) => t.earned != null ? b.ne - a.ne || b.best - a.best : b.best - a.best || b.med - a.med);
  return `<table class="ftable"><thead><tr><th>Function</th>${t.earned != null ? '<th class="num">Earning it</th>' : ""}<th class="num">Strongest</th><th class="num hide-sm">Median</th></tr></thead><tbody>${L.map(b => { const F = S.index.functions[b.fn];
    return `<tr class="link" data-href="${fnLink(b.fn)}"><td><div class="fnrow">${F.cat ? `<span class="k-${F.cat}">${catIcon(F.cat, "sm")}</span>` : ""}<a class="fn" href="${fnLink(b.fn)}">${fnName(b.fn)}</a><span class="mod">${esc(F.module)}</span></div></td>
      ${t.earned != null ? `<td class="num">${b.ne} of ${b.sc.length}</td>` : ""}<td class="num">${tagBar(b.best)} ${b.best.toFixed(2)}</td><td class="num hide-sm">${tagBar(b.med)} ${b.med.toFixed(2)}</td></tr>`; }).join("")}</tbody></table>`;
}

// ---------- about ----------
function viewAbout() {
  setNav("about");
  const ix = S.index;
  $("#view").innerHTML = `<div class="prose"><div class="page-h"><h1>About</h1></div>
    <p>This site lays out the default feature set of <a href="${ix.repo}" target="_blank" rel="noopener">pyhctsa</a>, a Python library of time-series features
      (<a href="${ix.docs}" target="_blank" rel="noopener">documentation</a>), as a hierarchy of <b>functions</b> (each a method, implemented as one
      Python function), <b>parameter settings</b> (each setting the default feature set runs a function with) and <b>features</b> (one output of one
      setting). Each function page explains what the method measures, how pyhctsa computes it, its arguments and its outputs, and every feature has a
      one-sentence description at its setting.</p>
    <p>Functions are placed in ${ix.categories.length - 1} categories by the property of a series they measure, each with its own icon and color, and
      Misc: ${ix.categories.map(c => `<span class="k-${c.key}">${catIcon(c.key, "xs")}</span> ${esc(c.name)}`).join(", ")}.</p>
    <h2>Empirical behavior</h2>
    <p>Every feature was computed on the <a href="${ix.corpus.url}" target="_blank" rel="noopener">1000×1000 collection</a> (${ix.corpus.n} simulated time series, 1000 samples each; <a href="https://doi.org/${ix.corpus.doi}" target="_blank" rel="noopener">doi:${ix.corpus.doi}</a>)
      with pyhctsa ${ix.version ? `<a href="${ix.repo}/releases/tag/${encodeURIComponent(ix.version)}" target="_blank" rel="noopener">${esc(ix.version)}</a>` : `at commit <a href="${ix.repo}/tree/${ix.commit}" target="_blank" rel="noopener"><code>${ix.commit.slice(0, 8)}</code></a>`}.${ix.corpus.features_doi ? ` The full feature matrix is the file <code>${esc(ix.corpus.features_file)}</code> in <a href="https://doi.org/${ix.corpus.features_doi}" target="_blank" rel="noopener">version 2 of the dataset record</a> (doi:${ix.corpus.features_doi}).` : ""}</p>
    <ul>
      <li>A feature is <b>clean</b> when it is defined (finite) on all ${ix.corpus.n} series and not constant: ${nfmt(ix.counts.clean)} of ${nfmt(ix.counts.features)}.</li>
      <li><b>Similarity</b> between two features is |Spearman ρ| across the series: whether they order the series alike, whatever their units or scaling.</li>
      <li><b>Redundancy groups</b> merge clean features by average-linkage clustering on 1 − |ρ|, cut at mean |ρ| ≥ ${S.index.near_dup}. <em>Distinct</em> counts a function's groups.</li>
      <li>The <b>map</b> embeds clean features with t-SNE and UMAP on the distance 1 − |ρ|.</li>
    </ul>
    <p>These relations are measured on one collection of series, so they describe how methods behave on these dynamics. Two features that agree here may part ways on other data.</p>
    ${ix.tags?.length ? `<h2>Tags</h2>
    <p>A <a href="#/tags">tag</a> is a property a feature can have. Each of the ${ix.tags.length} tags is scored per feature from 0 to 1 on its own datasets, built to test that property, rather than on the 1000×1000 collection:
      invariances transform each series and check the value does not change, contrasts pair each series with a counterpart that differs in one property, and dependences vary a known quantity of the process or the recording.
      ${listJoin(ix.tags.filter(t => !t.graded).map(t => esc(t.name)))} have a rule for earning the tag; the others are graded against a chance floor.</p>
    <p>Each feature's tags are drawn as a <b>barcode</b> of ${ix.barcode.cells.length} cells in five groups: what the feature ignores, what it tracks, what it detects, which changes over time it responds to, and caveats about how the series was recorded.
      A cell is <em>above chance</em> when its score is at or above the tag's chance floor (the 99.9th percentile of the score of a feature unrelated to the property, simulated on the tag's own datasets), and a <em>standout</em> when it is also in the top 15% of features (or the tag is earned).
      Above chance is not the same as specific: a feature can track several properties at once, so read a barcode as a whole.</p>` : ""}
    <p class="muted">Built ${ix.built}.</p></div>`;
}

// ---------- search ----------
function wireSearch() {
  const q = $("#q"), sr = $("#sr");
  let hits = [], sel = 0;
  const run = () => {
    const t = q.value.trim().toLowerCase();
    if (!t) { sr.hidden = true; q.setAttribute("aria-expanded", "false"); return; }
    const F = S.index.functions;
    // functions match by name, id, summary, or their old (MATLAB) name, which is not shown
    const fh = Object.keys(F).filter(n => n.toLowerCase().includes(t) || F[n].summary.toLowerCase().includes(t) || (F[n].alias || "").toLowerCase().includes(t))
      .sort((a, b) => (F[b].name.toLowerCase().startsWith(t) - F[a].name.toLowerCase().startsWith(t)) || F[a].name.localeCompare(F[b].name)).slice(0, 12)
      .map(n => ({ href: fnLink(n), kind: "function", label: fnName(n), sub: F[n].summary }));
    const rank = f => { const n = f.name.toLowerCase(), fl = (f.field || "").toLowerCase(); return fl === t || n === t ? 0 : n.startsWith(t) || fl.startsWith(t) ? 1 : n.includes(t) ? 2 : featText(f).toLowerCase().includes(t) ? 3 : 4; };
    const xh = S.feats.filter(f => f.name.toLowerCase().includes(t) || featText(f).toLowerCase().includes(t) || (f.d || "").toLowerCase().includes(t))
      .map(f => [rank(f), f]).sort((a, b) => a[0] - b[0] || a[1].id - b[1].id).slice(0, 20).map(x => x[1])
      .map(f => ({ href: fnLink(f.fn, f.name), kind: "feature", label: featLabel(f, { info: false }) + miniBar(f.bar), sub: f.d || f.name }));
    const th = (S.index.tags || []).filter(x => x.name.toLowerCase().includes(t) || x.key.includes(t) || x.description.toLowerCase().includes(t)).slice(0, 5)
      .map(x => ({ href: `#/tag/${x.key}`, kind: "tag", label: esc(x.name), sub: x.description }));
    hits = [...th, ...fh, ...xh]; sel = 0;
    sr.innerHTML = hits.length ? hits.map((h, i) => `<a class="hit" role="option" href="${h.href}" aria-selected="${i === sel}"><b><i>${h.kind}</i>${h.label || esc(h.name)}</b><span>${h.kind === "feature" || h.rich ? rich(h.sub) : esc(h.sub)}</span></a>`).join("") : '<div class="none">No matches</div>';
    sr.hidden = false; q.setAttribute("aria-expanded", "true");
  };
  q.addEventListener("input", run);
  q.addEventListener("keydown", e => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length);
      sr.querySelectorAll(".hit").forEach((h, i) => h.setAttribute("aria-selected", i === sel)); sr.querySelectorAll(".hit")[sel]?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter" && hits[sel]) { location.hash = hits[sel].href; q.value = ""; sr.hidden = true; q.blur(); }
    else if (e.key === "Escape") { q.value = ""; sr.hidden = true; q.blur(); }
  });
  sr.addEventListener("click", () => { q.value = ""; sr.hidden = true; });
  q.addEventListener("blur", () => setTimeout(() => { sr.hidden = true; }, 150));
  addEventListener("keydown", e => { if (e.key === "/" && document.activeElement !== q && !$("#modal").open) { e.preventDefault(); q.focus(); } });
}

// ---------- routing ----------
function route() {
  tip(null);
  track(location.hash.replace(/^(#\/map)\/.+/, "$1"));
  const h = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  if (h[0] !== "fn") { $("#view").dataset.fn = ""; if ($("#modal").open) closeModal(false); }
  if (h[0] === "fn") return viewFunction(h[1], h[2]);
  if (h[0] === "cat") return viewCategory(h[1]);
  if (h[0] === "module") return viewModule(h[1]);
  if (h[0] === "families") return viewFamilies();
  if (h[0] === "map") return viewMap(h[1]);
  if (h[0] === "about") return viewAbout();
  $("#view").onclick = null;
  if (h[0] === "tags") return viewTags();
  if (h[0] === "find") return viewFind(h.slice(1).join("/"));
  if (h[0] === "tag") return viewTag(h[1]);
  viewHome();
}
let rz;
addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => {
  if (location.hash.startsWith("#/map")) drawMap();
  if (modalFeat && $("#modal").open && S.series) S.series.then(sd => { const a = annotated(modalFeat); drawRain(modalFeat, sd, a); renderAnnotated(modalFeat, sd, a); });
}, 150); });
// hover / focus hints: any element with data-hint
document.addEventListener("mouseover", e => { const h = e.target.closest("[data-hint]"); if (h) tip(e, h.dataset.hint); });
document.addEventListener("mousemove", e => { const h = e.target.closest("[data-hint]"); if (h) tip(e, h.dataset.hint); });
document.addEventListener("mouseout", e => { if (e.target.closest("[data-hint]") && !e.relatedTarget?.closest?.("[data-hint]")) tip(null); });
document.addEventListener("focusin", e => { const h = e.target.closest?.(".fi"); if (h) { const r = h.getBoundingClientRect(); tip({ clientX: r.right, clientY: r.bottom }, h.dataset.hint); } });
document.addEventListener("focusout", e => { if (e.target.closest?.(".fi")) tip(null); });
boot().catch(e => { $("#view").innerHTML = `<p>Could not load the site's data (${esc(e.message)}). Reload the page to try again.</p>`; });
