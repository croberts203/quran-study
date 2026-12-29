// Shared helpers: DOM, data loading, references, the side panel and settings.
import { CONFIG } from "./config.js";

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith("--")) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
export const $ = (s) => document.querySelector(s);
export function fill(el, ...kids) {
  el.replaceChildren(...kids.flat(Infinity).filter((k) => k !== null && k !== undefined && k !== false));
  return el;
}
export const main = () => $("#main");

// ------------------------------------------------------------ data
const cache = new Map();
// Replaced with the commit id by the build, so every deploy fetches fresh data files.
const BUILD = "dev";
const bust = (path) => (/^https?:/.test(path) || BUILD === "dev" ? path : path + (path.includes("?") ? "&" : "?") + "b=" + BUILD);
export function getJSON(path) {
  if (!cache.has(path)) cache.set(path, fetch(bust(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return cache.get(path);
}
export const D = "../data/";

// ------------------------------------------------------------ settings
const SKEY = "quran-sources:settings:v1";
export const settings = Object.assign({
  theme: "auto", fs: 18, arFs: 30, arabic: "uthmani", wbw: true, translit: false,
  trans: ["eng_ummmuhammad", "eng_mohammedmarmadu"], tafsir: "en-tafisr-ibn-kathir", reciter: "Alafasy_128kbps",
  markers: true, hardMarks: true, startHidden: false, extra: [],
}, (() => { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch { return {}; } })());
export function saveSettings() {
  try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* blocked */ }
  applySettings();
}
const darkQuery = matchMedia("(prefers-color-scheme: dark)");
darkQuery.addEventListener?.("change", () => { if (settings.theme === "auto") applySettings(); });
export function applySettings() {
  // "auto" follows the device, so every dark-theme rule in style.css applies either way
  document.documentElement.dataset.theme = settings.theme === "auto" ? (darkQuery.matches ? "dark" : "light") : settings.theme;
  document.documentElement.style.setProperty("--fs", settings.fs + "px");
  document.documentElement.style.setProperty("--ar-fs", settings.arFs + "px");
}

// ------------------------------------------------------------ references
// "2:255", "2:255-2:260", "2:255-260"
export function parseRange(r) {
  const m = String(r).match(/^(\d+):(\d+)(?:-(?:(\d+):)?(\d+))?$/);
  if (!m) return null;
  const s = +m[1], v = +m[2];
  const s2 = m[3] ? +m[3] : s, v2 = m[4] ? +m[4] : v;
  return { s, v, s2, v2 };
}
export function covers(r, s, v) {
  const x = typeof r === "string" ? parseRange(r) : r;
  if (!x) return false;
  const a = x.s * 1000 + x.v, b = x.s2 * 1000 + x.v2, c = s * 1000 + v;
  return c >= a && c <= b;
}
export let SURAHS = [];
export function setSurahs(list) { SURAHS = list; }
export const surah = (n) => SURAHS[n - 1];
export function fmtRef(r) {
  const x = parseRange(r);
  if (!x) return r;
  const nm = surah(x.s)?.name || `Surah ${x.s}`;
  if (x.s === x.s2 && x.v === x.v2) return `${nm} ${x.s}:${x.v}`;
  if (x.s === x.s2) return `${nm} ${x.s}:${x.v}–${x.v2}`;
  return `${x.s}:${x.v}–${x.s2}:${x.v2}`;
}
export function refLink(r, label) {
  const x = parseRange(r);
  if (!x) return h("span", {}, r);
  return h("a", { href: `#/read/${x.s}/${x.v}`, class: "ref", onclick: () => closePanel() }, label || fmtRef(r));
}
// User input: "2:255", "baqara 255", "al-baqarah 2", "Yasin"
export function parseUserRef(q) {
  q = q.trim();
  let m = q.match(/^(\d{1,3})\s*[:. ]\s*(\d{1,3})$/);
  if (m && +m[1] >= 1 && +m[1] <= 114) return { s: +m[1], v: +m[2] };
  m = q.match(/^(\d{1,3})$/);
  if (m && +m[1] >= 1 && +m[1] <= 114) return { s: +m[1], v: null };
  m = q.match(/^([a-z'\- ]+?)\s*(\d{1,3})?(?:\s*[:.]\s*(\d{1,3}))?$/i);
  if (m) {
    const norm = (t) => t.toLowerCase().replace(/^(surat?|sura|surah)\s+/, "").replace(/^(al|an|ar|as|at|ad|adh|az|ash|ath)[- ]/, "").replace(/[^a-z]/g, "");
    const k = norm(m[1]);
    if (k.length >= 3) {
      const hit = SURAHS.find((s) => norm(s.name) === k) || SURAHS.find((s) => norm(s.name).startsWith(k)) || SURAHS.find((s) => s.en.toLowerCase().replace(/[^a-z]/g, "") === k);
      if (hit) return { s: hit.n, v: m[3] ? +m[3] : m[2] ? +m[2] : null };
    }
  }
  return null;
}

// Bible references ("Gen.4.8", "Gen.4.1-16") → biblestruth.com
let BIBLE = null;
export function setBibleBooks(b) { BIBLE = b; }
export function bibleLink(osis) {
  const m = osis.match(/^([1-3]?[A-Za-z]+)\.(\d+)(?:\.(\d+))?(?:-(\d+))?$/);
  if (!m) return h("span", {}, osis);
  const name = BIBLE?.find((b) => b.osis === m[1])?.name || m[1];
  const label = `${name} ${m[2]}${m[3] ? ":" + m[3] : ""}${m[4] ? "–" + m[4] : ""}`;
  return h("a", { href: `https://biblestruth.com/app/#/read/${m[1]}/${m[2]}${m[3] ? "/" + m[3] : ""}`, target: "_blank", rel: "noopener", class: "ext bible-link", title: "Open on biblestruth.com" }, label, " ↗");
}

// hadith references: "bukhari:4986" (Muslim uses the standard 'Abd al-Baqi number)
export const COLL_NAMES = { bukhari: "Bukhari", muslim: "Muslim", abudawud: "Abu Dawud", tirmidhi: "Tirmidhi", nasai: "Nasa'i", ibnmajah: "Ibn Majah", malik: "Muwatta Malik", nawawi: "Nawawi 40", qudsi: "Hadith Qudsi" };
export function hadithLabel(ref) { const [c, n] = ref.split(":"); return `${COLL_NAMES[c] || c} ${n}`; }

export function extLink(href, label, cls = "ext") {
  return h("a", { href, target: "_blank", rel: "noopener", class: cls }, label, " ↗");
}
export function sourcesList(sources) {
  if (!sources?.length) return null;
  return h("ul", { class: "ext-list small" }, sources.map((s) => h("li", {},
    s.a, s.a ? ", " : "", h("i", {}, s.t), s.j ? `, ${s.j}` : "", s.b ? ` (${s.b})` : "", s.y ? ` (${s.y})` : "", " ",
    s.doi ? [extLink(`https://doi.org/${s.doi}`, "DOI", "ext small"), " "] : null,
    s.u ? extLink(s.u, "link") : extLink(`https://search.worldcat.org/search?q=${encodeURIComponent((s.t || "") + " " + (s.a || "").split(/[ ,]/).slice(-1)[0])}`, "library", "ext small"))));
}

// ------------------------------------------------------------ side panel
export function openPanel(title, ...content) {
  const p = $("#panel");
  fill(p,
    h("div", { class: "panel-head" }, h("h2", {}, title), h("button", { class: "icon", title: "Close", onclick: closePanel }, "✕")),
    h("div", { class: "panel-body" }, ...content, /^(Welcome|Settings)/.test(title) ? null : correctionBox(title)));
  p.classList.add("open");
  document.body.classList.add("panel-open");
  p.querySelector(".panel-body").scrollTop = 0;
  return p.querySelector(".panel-body");
}
// "Suggest a correction": a small form at the foot of every detail panel. Suggestions go to the
// shared corrections table (Supabase function "suggest"), tagged with the page and entry.
const SUGGEST_URL = "https://rkxzfzzjzrnkiyopbdke.supabase.co/functions/v1/suggest";
// opts changes the wording, and adds text (attach) to what is sent: used to report an AI answer.
export function correctionBox(title, item, opts = {}) {
  const wrap = h("div", { class: "corr" });
  const page = location.host + location.pathname + location.hash;
  const open = () => {
    const msg = h("textarea", { rows: 4, maxlength: opts.attach ? 1000 : 4000, placeholder: opts.placeholder || "What should be corrected or added? A source helps." });
    const contact = h("input", { type: "text", maxlength: 200, placeholder: "Your name or email (optional, if you'd like a reply)" });
    const trap = h("input", { type: "text", name: "website", tabindex: "-1", autocomplete: "off", class: "corr-trap", "aria-hidden": "true" });
    const status = h("p", { class: "small muted", role: "status" });
    const send = h("button", { class: "btn", onclick: async () => {
      if (msg.value.trim().length < 3) { status.textContent = "Please write a few words about what should change."; msg.focus(); return; }
      send.disabled = true; status.textContent = "Sending…";
      try {
        const r = await fetch(SUGGEST_URL, { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ page, item: item || "", title, message: msg.value + (opts.attach || ""), contact: contact.value, website: trap.value, lang: document.documentElement.lang || "en" }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Could not send");
        fill(wrap, h("p", { class: "small corr-done" }, opts.done || "✓ Thank you — your suggestion was sent and will be reviewed."));
      } catch (e) {
        send.disabled = false;
        status.textContent = (e.message && e.message !== "Failed to fetch" ? e.message + " " : "") + "You can also email it instead:";
        status.append(" ", h("a", { href: `mailto:contact@quransources.com?subject=${encodeURIComponent("Correction: " + title)}&body=${encodeURIComponent(msg.value + (opts.attach || "").slice(0, 1200) + "\n\nPage: " + location.href)}` }, "contact@quransources.com"));
      }
    } }, opts.button || "Send suggestion");
    fill(wrap, h("p", { class: "small" }, h("b", {}, opts.heading || "Suggest a correction"), " — about: ", opts.about || title), opts.note ? h("p", { class: "tiny muted" }, opts.note) : null,
      msg, contact, trap, h("div", { class: "corr-row" }, send, h("button", { class: "linkish small", onclick: () => fill(wrap, opener) }, "Cancel")), status);
    msg.focus();
  };
  const opener = h("button", { class: "linkish small corr-open", onclick: open }, opts.opener || "✎ Suggest a correction");
  wrap.append(opener);
  return wrap;
}
export function closePanel() { $("#panel").classList.remove("open"); document.body.classList.remove("panel-open"); }

export function fold(summary, ...body) {
  return h("details", { class: "fold" }, h("summary", {}, summary), h("div", { class: "fold-body" }, ...body));
}
export const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ------------------------------------------------------------ Arabic helpers
const DIAC = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g;
export function arNorm(t) {
  return (t || "").replace(DIAC, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي").replace(/ة/g, "ه");
}
// The consonantal skeleton (rasm) without dots, roughly as the earliest manuscripts wrote it.
const RASM = { "ب": "ٮ", "ت": "ٮ", "ث": "ٮ", "ن": "ں", "ي": "ى", "ئ": "ى", "ج": "ح", "خ": "ح", "ذ": "د", "ز": "ر", "ش": "س", "ض": "ص", "ظ": "ط", "غ": "ع", "ف": "ڡ", "ق": "ٯ", "ة": "ه", "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ؤ": "و" };
export function toRasm(t) {
  const s = (t || "").replace(DIAC, "").replace(/ء/g, "");
  // ن and ي are only distinguished from ب-shapes by dots inside a word; at the end they keep their own shape.
  return [...s].map((ch, i, a) => {
    const next = a[i + 1];
    const medial = next && /[\u0621-\u064A\u0671-\u06D3]/.test(next);
    if ((ch === "ن" || ch === "ي" || ch === "ئ") && medial) return "ٮ";
    return RASM[ch] || ch;
  }).join("");
}
export const AR_DIGITS = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
export { CONFIG };
