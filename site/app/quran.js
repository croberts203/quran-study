// Loading Quran texts and showing short passages.
import { h, getJSON, D, settings, parseRange, refLink, fmtRef, toRasm, SURAHS } from "./util.js";

export let manifest = { arabic: [], translations: [], hadith: [], errors: [] };
export function setManifest(m) { manifest = m || manifest; }
const LIB = "https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions/";

// Bundled editions live in data/quran/<id>.json as [surah][verse] arrays.
// Library editions (added by the reader from the online collection) are
// fetched whole from the fawazahmed0/quran-api CDN and converted the same way.
const libCache = new Map();
export async function edition(id) {
  if (manifest.translations.some((t) => t.id === id) || ["uthmani", "simple", "translit"].includes(id)) return getJSON(`${D}quran/${id}.json`);
  if (!libCache.has(id)) libCache.set(id, fetch(`${LIB}${id.replace(/_/g, "-")}.min.json`).then((r) => r.ok ? r.json() : null).then((d) => {
    if (!d) return null;
    const out = Array.from({ length: 114 }, () => []);
    for (const v of d.quran) out[v.chapter - 1][v.verse - 1] = v.text;
    return out;
  }).catch(() => null));
  return libCache.get(id);
}
export function transInfo(id) {
  return manifest.translations.find((t) => t.id === id) || settings.extra.find((t) => t.id === id) || { id, short: id, name: id, dir: "ltr" };
}
export async function verse(id, s, v) { const e = await edition(id); return e?.[s - 1]?.[v - 1] || ""; }

// Some of the older translations have damaged verses in the only free copy (the build lists them in manifest "gaps").
// Say so, rather than show a stray letter or a blank.
export function gapNote(id, s, v) {
  const g = manifest.translations.find((t) => t.id === id)?.gaps?.[`${s}:${v}`];
  return g ? h("span", { class: "small muted" }, " ", g === "letters" ? "[The separate Arabic letters that open this verse were lost in our copy of this translation.]"
    : g === "part" ? "[Part of this verse is missing in our copy of this translation.]" : "[This verse is missing in our copy of this translation.]") : null;
}

export function arabicText(t, mode = settings.arabic) { return mode === "rasm" ? toRasm(t) : t; }

// A short passage: Arabic plus the first chosen translation, verse by verse.
export function passageBox(ref, { max = 12, trans } = {}) {
  const x = parseRange(ref);
  const box = h("div", { class: "passage-box" }, h("div", { class: "small muted" }, refLink(ref), " · loading…"));
  if (!x) return box;
  (async () => {
    const tid = trans || settings.trans[0] || "eng_ummmuhammad";
    const [ar, tr] = await Promise.all([edition(settings.arabic === "simple" ? "simple" : "uthmani"), edition(tid)]);
    const rows = [];
    for (let s = x.s; s <= x.s2; s++) {
      const n = SURAHS[s - 1]?.verses || 0;
      for (let v = s === x.s ? x.v : 1; v <= (s === x.s2 ? x.v2 : n); v++) {
        if (rows.length >= max) break;
        rows.push(h("div", { class: "pv" },
          h("div", { class: "ar pv-ar", lang: "ar", dir: "rtl" }, arabicText(ar?.[s - 1]?.[v - 1] || "", settings.arabic === "rasm" ? "rasm" : "x"), " ", h("a", { class: "pv-n", href: `#/read/${s}/${v}` }, `${s}:${v}`)),
          h("div", { class: "pv-tr" }, tr?.[s - 1]?.[v - 1] || "", gapNote(tid, s, v))));
      }
    }
    const total = (x.s === x.s2) ? x.v2 - x.v + 1 : 99;
    box.replaceChildren(...[h("div", { class: "small muted" }, refLink(ref), " · ", transInfo(tid).short), ...rows,
      total > max ? h("div", { class: "small" }, h("a", { href: `#/read/${x.s}/${x.v}` }, "Read the whole passage →")) : null].filter(Boolean));
  })();
  return box;
}
export { fmtRef };
