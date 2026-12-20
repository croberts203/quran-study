// Hadith: browse the collections, read a book, open one hadith, search.
import { h, $, fill, main, getJSON, D, openPanel, COLL_NAMES, hadithLabel, esc, arNorm, extLink, settings } from "./util.js";
import { store } from "./store.js";
import { manifest } from "./quran.js";

const SUNNAH = { bukhari: "bukhari", muslim: "muslim", abudawud: "abudawud", tirmidhi: "tirmidhi", nasai: "nasai", ibnmajah: "ibnmajah", malik: "malik", nawawi: "nawawi40", qudsi: "qudsi40" };

export const meta = (c) => getJSON(`${D}hadith/${c}/meta.json`);
const bookFile = (c, b) => getJSON(`${D}hadith/${c}/${b}.json`);

// row: [hadithnumber, arabicnumber, numberInBook, english, arabic, grades]
const refNum = (c, row) => (c === "muslim" ? Math.floor(+row[1]) : row[0]);

export async function findHadith(c, n) {
  const m = await meta(c);
  if (!m) return null;
  const key = c === "muslim" ? ["afirst", "alast"] : ["first", "last"];
  const cands = m.books.filter((b) => b[key[0]] != null && n >= b[key[0]] && n <= b[key[1]]);
  for (const b of cands.length ? cands : m.books) {
    const rows = await bookFile(c, b.n);
    const r = rows?.find((x) => refNum(c, x) === n);
    if (r) return { row: r, book: b, meta: m };
    if (!cands.length) continue;
  }
  return null;
}

function gradeChips(grades) {
  if (!grades?.length) return null;
  return h("div", { class: "chips" }, grades.map(([who, g]) => {
    const k = /da'?if|daif|weak|munkar|mawdu|fabricat/i.test(g) ? "g-weak" : /hasan/i.test(g) && !/sahih/i.test(g) ? "g-hasan" : /sahih/i.test(g) ? "g-sahih" : "g-other";
    return h("span", { class: `grade ${k}`, title: who }, g, h("span", { class: "muted tiny" }, " · ", who));
  }));
}
function collNote(c) {
  return c === "bukhari" || c === "muslim" ? h("div", { class: "small muted" }, "Hadith in Bukhari and Muslim are accepted as sound (sahih) by Sunni scholars without separate grading. See Study → How reliable are the hadith?") : null;
}

export function hadithBody(c, row, { book } = {}) {
  const n = refNum(c, row);
  const key = `h:${c}:${n}`;
  return h("div", { class: "hadith" },
    h("div", { class: "hadith-ref small" }, h("b", {}, `${COLL_NAMES[c] || c} ${n}`), book ? ` · Book ${book.n}: ${book.name}` : "", ` · in-book ${row[2]}`),
    row[4] ? h("p", { class: "ar hadith-ar", lang: "ar", dir: "rtl" }, row[4]) : null,
    h("p", { class: "hadith-en" }, row[3] || h("i", { class: "muted" }, "(No English translation in this edition.)")),
    gradeChips(row[5]) || collNote(c),
    h("div", { class: "row small" },
      extLink(`https://sunnah.com/${SUNNAH[c]}:${n}`, "sunnah.com"),
      h("button", { class: "btn small", onclick: (e) => { const on = !store.get("bookmarks", key); store.set("bookmarks", key, on ? { t: Date.now() } : null); e.target.textContent = on ? "★ Saved" : "☆ Save"; } }, store.get("bookmarks", key) ? "★ Saved" : "☆ Save"),
      h("button", { class: "btn small", onclick: () => navigator.clipboard?.writeText(`${row[3]}\n— ${COLL_NAMES[c]} ${n}`) }, "Copy")));
}

export async function hadithPanel(ref) {
  const [c, nStr] = ref.split(":");
  const body = openPanel(hadithLabel(ref), h("p", { class: "muted" }, "Loading…"));
  const hit = await findHadith(c, +nStr);
  fill(body, hit ? [hadithBody(c, hit.row, { book: hit.book }), h("p", { class: "small" }, h("a", { href: `#/hadith/${c}/${hit.book.n}#h${+nStr}` }, "Read this hadith in its book →"))]
    : h("p", {}, "That hadith isn't in the downloaded collection. ", extLink(`https://sunnah.com/${SUNNAH[c]}:${nStr}`, "Open on sunnah.com")));
}
export function hadithChips(refs) {
  if (!refs?.length) return null;
  return h("div", { class: "chips" }, refs.map((r) => h("button", { class: "chip hadith-chip", onclick: () => hadithPanel(r) }, "📜 ", hadithLabel(r))));
}

// -------------------------------------------------------------- views
export async function viewHadith([c, b], q) {
  const el = main();
  if (!c) {
    fill(el, h("h1", {}, "Hadith"),
      h("p", { class: "lead" }, "The nine main Sunni collections in Arabic and English, with the grades given by Muslim hadith scholars. Hadith were compiled 150–250 years after Muhammad; see ", h("a", { href: "#/t/hadithstudies" }, "How reliable are the hadith?"), " for what historians and Muslim scholars say about their authenticity."),
      searchForm(),
      h("ul", { class: "cards" }, (manifest.hadith || []).map((x) => h("li", { class: "card" },
        h("h3", {}, h("a", { href: `#/hadith/${x.id}` }, x.name)), h("div", { class: "small muted" }, x.author), h("div", { class: "small" }, `${x.total.toLocaleString()} hadith`)))),
      !(manifest.hadith || []).length ? h("p", { class: "notice" }, "The hadith collections haven't been built yet. See More → About this app.") : null);
    return;
  }
  const m = await meta(c);
  if (!m) { fill(el, h("p", {}, "Collection not found.")); return; }
  if (b === undefined) {
    fill(el, h("p", { class: "small" }, h("a", { href: "#/hadith" }, "← All collections")), h("h1", {}, m.name), h("p", { class: "muted" }, `${m.author} · ${m.total.toLocaleString()} hadith`),
      searchForm(c),
      h("ol", { class: "book-list" }, m.books.map((bk) => h("li", { value: bk.n }, h("a", { href: `#/hadith/${c}/${bk.n}` }, bk.name), h("span", { class: "muted small" }, ` · ${bk.count}`)))));
    return;
  }
  const bk = m.books.find((x) => x.n === +b);
  fill(el, h("p", {}, "Loading…"));
  const rows = await bookFile(c, +b);
  const i = m.books.indexOf(bk);
  const nav = h("div", { class: "chapter-nav" },
    i > 0 ? h("a", { class: "btn", href: `#/hadith/${c}/${m.books[i - 1].n}` }, "← ", m.books[i - 1].name) : h("span"),
    i < m.books.length - 1 ? h("a", { class: "btn", href: `#/hadith/${c}/${m.books[i + 1].n}` }, m.books[i + 1].name, " →") : h("span"));
  fill(el, h("p", { class: "small" }, h("a", { href: "#/hadith" }, "Hadith"), " › ", h("a", { href: `#/hadith/${c}` }, m.name)),
    h("h1", {}, `Book ${bk?.n ?? b}: ${bk?.name || ""}`), h("p", { class: "muted small" }, `${rows?.length || 0} hadith`),
    (rows || []).map((r) => h("div", { class: "card hadith-card", id: `h${refNum(c, r)}` }, hadithBody(c, r, { book: bk }))), nav);
  const target = location.hash.split("#")[2];
  if (target) setTimeout(() => document.getElementById(target)?.scrollIntoView({ block: "start" }), 50);
}

function searchForm(c) {
  return h("form", { class: "search-form", onsubmit: (e) => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/hadithsearch?q=${encodeURIComponent(f.get("q"))}&c=${f.get("c")}`; } },
    h("input", { type: "search", name: "q", placeholder: "Search hadith (English words or a number)", required: true }),
    h("select", { name: "c" }, h("option", { value: "all" }, "All collections"), (manifest.hadith || []).map((x) => h("option", { value: x.id, selected: x.id === c }, x.name))),
    h("button", { class: "btn primary" }, "Search"));
}

export async function viewHadithSearch(_p, q) {
  const el = main();
  const term = (q?.get("q") || "").trim();
  const which = q?.get("c") || "all";
  const colls = which === "all" ? (manifest.hadith || []).map((x) => x.id) : [which];
  fill(el, h("p", { class: "small" }, h("a", { href: "#/hadith" }, "← Hadith")), h("h1", {}, "Search hadith"), searchForm(which === "all" ? null : which), h("p", { class: "muted" }, "Searching…"));
  if (!term) return;
  const num = term.match(/^(\d+)$/);
  const out = [];
  if (num) {
    for (const c of colls) { const hit = await findHadith(c, +num[1]); if (hit) out.push(h("div", { class: "card" }, hadithBody(c, hit.row, { book: hit.book }))); }
  } else {
    const words = term.toLowerCase().split(/\s+/).filter(Boolean);
    const phrase = term.match(/^"(.+)"$/)?.[1]?.toLowerCase();
    let total = 0;
    for (const c of colls) {
      const rows = await getJSON(`${D}hadith/${c}/search.json`);
      const hits = (rows || []).filter(([, , t]) => { const l = t.toLowerCase(); return phrase ? l.includes(phrase) : words.every((w) => l.includes(w)); });
      total += hits.length;
      if (!hits.length) continue;
      const re = new RegExp(`(${(phrase ? [phrase] : words).map(esc).join("|")})`, "gi");
      out.push(h("h2", {}, `${COLL_NAMES[c]} · ${hits.length}`), h("ul", { class: "saved" }, hits.slice(0, 60).map(([n, b, t]) => {
        const i = t.toLowerCase().search(re); const start = Math.max(0, i - 120);
        const snip = (start ? "…" : "") + t.slice(start, start + 320) + "…";
        const nn = c === "muslim" ? null : n;
        return h("li", {}, h("button", { class: "linkish", onclick: () => nn ? hadithPanel(`${c}:${nn}`) : openMuslim(c, n) }, `${COLL_NAMES[c]} ${nn ?? ""}`), " ",
          h("span", {}, ...snip.split(re).map((part, k) => k % 2 ? h("mark", {}, part) : part)));
      })), hits.length > 60 ? h("p", { class: "small muted" }, `Showing 60 of ${hits.length}. Add more words to narrow the search.`) : null);
    }
    out.unshift(h("p", { class: "muted" }, `${total} hadith contain ${phrase ? "that phrase" : "all of those words"}.`));
  }
  fill(el, h("p", { class: "small" }, h("a", { href: "#/hadith" }, "← Hadith")), h("h1", {}, "Search hadith"), searchForm(which === "all" ? null : which), out.length ? out : h("p", {}, "Nothing found."));
}
// Muslim's search index stores the internal number; open via its book.
async function openMuslim(c, internal) {
  const m = await meta(c);
  for (const b of m.books) {
    if (internal < b.first || internal > b.last) continue;
    const rows = await bookFile(c, b.n);
    const r = rows.find((x) => x[0] === internal);
    if (r) { openPanel(`${COLL_NAMES[c]} ${refNum(c, r)}`, hadithBody(c, r, { book: b })); return; }
  }
}
export { arNorm, settings, $ };
