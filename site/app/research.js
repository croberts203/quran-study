// The research tabs: one generic list + panel renderer for every JSON file in site/.
import { h, fill, main, getJSON, openPanel, fold, sourcesList, refLink, bibleLink, parseRange, covers, fmtRef, extLink } from "./util.js";
import { passageBox } from "./quran.js";
import { hadithChips } from "./hadith.js";
import { store } from "./store.js";

export const TABS = {
  variants: { file: "variants.json", icon: "✎", label: "Variant readings and lost verses", q: "Is the text the same everywhere?", color: "#7a3d8a" },
  manuscripts: { file: "manuscripts.json", icon: "📜", label: "The oldest copies", q: "Is the text the same everywhere?", color: "#8a5a2b" },
  composition: { file: "composition.json", icon: "🏛", label: "How the Quran came together", q: "Who compiled it, and when?", color: "#5b6b2b" },
  early: { file: "early-sources.json", icon: "🗿", label: "Outside sources: the earliest records", q: "Who compiled it, and when?", color: "#6a5acd" },
  parallels: { file: "parallels.json", icon: "📚", label: "The Quran and earlier Jewish and Christian writings", q: "Where do its stories come from?", color: "#2b6a8a" },
  abrogation: { file: "abrogation.json", icon: "↺", label: "Abrogation: verses that replace verses", q: "Does it agree with itself?", color: "#5b6b2b" },
  contradictions: { file: "contradictions.json", icon: "⇆", label: "Passages that appear to conflict", q: "Does it agree with itself?", color: "#a33b3b" },
  prophecies: { file: "prophecies.json", icon: "🔮", label: "Prophecies in context", q: "Did its predictions come true?", color: "#6a1b9a" },
  claims: { file: "claims.json", icon: "🔬", label: "History and science claims", q: "Did its predictions come true?", color: "#1565c0" },
  hadithstudies: { file: "hadith-studies.json", icon: "🔗", label: "How reliable are the hadith?", q: "Can we trust the hadith?", color: "#8a5a2b" },
  bias: { file: "translation-bias.json", icon: "⚖", label: "Translation choices", q: "Can I trust my translation?", color: "#ef6c00" },
  hard: { file: "hard-passages.json", icon: "⚠", label: "Difficult Passages", q: "Hard questions", color: "#b33a3a" },
  firsts: { file: "firsts.json", icon: "🌱", label: "Good Ideas the Quran Put Forward", q: "Hard questions", color: "#2e7d32" },
};
export const loadTab = (k) => getJSON(`../${TABS[k].file}`);

const commonsURL = (file, w) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}`;
export function docFigure(img, alt, opts = {}) {
  if (!img?.file) return null;
  const page = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(img.file.replace(/ /g, "_"))}`;
  const credit = [img.by ? `Photo: ${img.by}` : null, img.lic, "via Wikimedia Commons"].filter(Boolean).join(" · ");
  return h("figure", { class: `doc-fig${opts.small ? " sm" : ""}` },
    h("a", { href: page, target: "_blank", rel: "noopener", title: "Open the full-size picture on Wikimedia Commons" },
      h("img", { src: commonsURL(img.file, opts.small ? 480 : 1000), alt: `Photo: ${alt}`, loading: "lazy", onerror: (e) => e.target.closest("figure")?.remove() })),
    h("figcaption", { class: "tiny muted" }, img.cap ? [img.cap, " · "] : null, opts.where ? [h("b", {}, "Location: "), opts.where, " · "] : null, credit, " · ", h("a", { href: page, target: "_blank", rel: "noopener" }, "full size ›")));
}
// verse → [{tab, item}] for markers in the reader
let VIDX = null;
export async function verseIndex() {
  if (VIDX) return VIDX;
  const idx = [];
  await Promise.all(Object.keys(TABS).map(async (k) => {
    const d = await loadTab(k);
    for (const it of d?.items || []) {
      const refs = [...(it.refs || []), ...(it.a?.refs || []), ...(it.b?.refs || []), ...(it.coverage || [])];
      for (const r of new Set(refs)) { const x = parseRange(r); if (x) idx.push({ k, it, x, cov: (it.coverage || []).includes(r) }); }
    }
  }));
  VIDX = idx;
  return idx;
}
export function entriesFor(idx, s, v) { return idx.filter((e) => covers(e.x, s, v)); }

function catChip(d, it) {
  const c = d.categories?.[it.cat];
  return c ? h("span", { class: "status-chip", style: { "--sc": c.color } }, c.label) : null;
}
function statusChip(d, it) {
  const st = d.statuses?.[it.status];
  if (st?.color) return h("span", { class: "status-chip", style: { "--sc": st.color } }, st.label);
  if (st?.cls) return h("span", { class: `claim-status ${st.cls}` }, st.label);
  const s2 = d.stances?.[it.stance];
  if (s2) return h("span", { class: `stance ${s2.cls}` }, s2.label);
  const c2 = d.consensus?.[it.consensus];
  if (c2) return h("span", { class: `cons ${c2.cls}` }, c2.label);
  return null;
}
const VERDICTS = ["Convinced by the traditional view", "Convinced by the critical view", "Undecided", "Needs more study"];

export function entryBody(k, d, it) {
  const views = it.views || [];
  return [
    h("div", { class: "chips" }, catChip(d, it), statusChip(d, it)),
    docFigure(it.img, it.title, { where: it.held }),
    it.date ? h("p", { class: "small" }, h("b", {}, "Date: "), it.date) : null,
    it.held ? h("p", { class: "small" }, h("b", {}, "Where it is now: "), it.held) : null,
    h("p", { class: "lead" }, it.summary),
    it.context ? h("dl", { class: "w5" }, ...[["Who", it.context.who], ["When", it.context.when], ["Why", it.context.why], ["What it meant then", it.context.then]].filter((x) => x[1]).flatMap(([a, b]) => [h("dt", {}, a), h("dd", {}, b)])) : null,
    it.a && it.b ? h("div", { class: "disc-cols" },
      h("div", { class: "disc-col" }, h("div", { class: "disc-label" }, it.a.label), it.a.refs.slice(0, 2).map((r) => passageBox(r, { max: 6 }))),
      h("div", { class: "disc-arrow" }, "⇆"),
      h("div", { class: "disc-col" }, h("div", { class: "disc-label" }, it.b.label), it.b.refs.slice(0, 2).map((r) => passageBox(r, { max: 6 })))) : null,
    it.from && it.to ? h("div", { class: "disc-cols" },
      h("div", { class: "disc-col" }, h("div", { class: "disc-label" }, "Earlier ruling"), it.from.slice(0, 2).map((r) => passageBox(r, { max: 5 }))),
      h("div", { class: "disc-arrow" }, "→"),
      h("div", { class: "disc-col" }, h("div", { class: "disc-label" }, "Replaced by"), it.to.slice(0, 2).map((r) => passageBox(r, { max: 5 })))) : null,
    !it.a && !it.from && it.refs?.length && k !== "manuscripts" ? fold(`The text: ${fmtRef(it.refs[0])}`, passageBox(it.refs[0])) : null,
    (it.details || []).map((p) => h("p", {}, p)),
    it.found ? h("p", {}, h("b", {}, "Where it came from: "), it.found) : null,
    it.transmission ? h("p", { class: "small" }, h("b", {}, "How the text reached us: "), it.transmission) : null,
    it.coverage?.length ? h("p", { class: "small" }, h("b", {}, "Covers: "), it.coverage.map((r, i) => [i ? ", " : "", refLink(r)])) : null,
    it.explanations?.length ? h("div", {}, h("h4", {}, "Explanations offered"), h("ul", {}, it.explanations.map((x) => h("li", {}, x)))) : null,
    it.readings?.length ? h("div", {}, h("h4", {}, "How it is read"), h("ul", {}, it.readings.map((x) => h("li", {}, x)))) : null,
    it.before ? h("p", {}, h("b", {}, "Was it first? "), it.before) : null,
    it.tension?.length ? h("div", { class: "text-warn" }, h("b", {}, "Where other passages pull the other way"),
      h("ul", {}, it.tension.map((t) => h("li", {}, t.text, " ", (t.refs || []).map((r) => [" ", refLink(r)]), hadithChips(t.hadith))))) : null,
    views.length ? h("div", { class: "two-views" }, views.map((v) => h("div", { class: "card" }, h("div", { class: "disc-label" }, v.who), h("p", {}, v.text)))) : null,
    it.refs?.length > 1 ? h("p", { class: "small" }, h("b", {}, "Passages: "), it.refs.map((r, i) => [i ? " · " : "", refLink(r)])) : null,
    it.hadith?.length ? h("div", {}, h("b", { class: "small" }, "Hadith: "), hadithChips(it.hadith)) : null,
    it.bible?.length ? h("p", { class: "small" }, h("b", {}, "In the Bible (biblestruth.com): "), it.bible.map((b, i) => [i ? " · " : "", bibleLink(b)])) : null,
    it.sources?.some((x) => !x.g) ? h("div", { class: "refs-block" }, h("h4", {}, "Scholars and sources"), sourcesList(it.sources.filter((x) => !x.g))) : null,
    it.sources?.some((x) => x.g) ? h("div", { class: "refs-block" }, h("h4", {}, "Further reading on this topic"), sourcesList(it.sources.filter((x) => x.g))) : null,
    ["contradictions", "prophecies", "variants", "parallels", "abrogation", "claims"].includes(k) ? h("label", { class: "field small" }, "Your verdict: ",
      h("select", { onchange: (e) => store.set("verdicts", `${k}:${it.id}`, e.target.value || null) }, h("option", { value: "" }, "—"),
        VERDICTS.map((v) => h("option", { selected: store.get("verdicts", `${k}:${it.id}`) === v }, v)))) : null,
  ];
}
export async function entryPanel(k, id) {
  const d = await loadTab(k);
  const it = d?.items?.find((x) => x.id === id);
  if (it) openPanel(it.title, entryBody(k, d, it), h("p", { class: "small" }, h("a", { href: `#/t/${k}` }, `All of ${TABS[k].label} →`)));
}

export async function viewTab([k], q) {
  const el = main();
  const T = TABS[k];
  if (!T) { location.hash = "#/study"; return; }
  const d = await loadTab(k);
  if (!d) { fill(el, h("p", {}, "Could not load this section.")); return; }
  let cat = q?.get("cat") || "", text = q?.get("q") || "";
  const list = h("div");
  const draw = () => {
    const t = text.toLowerCase();
    const items = d.items.filter((it) => (!cat || it.cat === cat || it.status === cat || it.stance === cat) &&
      (!t || JSON.stringify(it).toLowerCase().includes(t)));
    fill(list, items.length ? items.map((it) => {
      const color = d.categories?.[it.cat]?.color || d.statuses?.[it.status]?.color || T.color;
      return h("div", { class: "card disc-card", style: { "--sc": color }, id: it.id },
        h("div", { class: "disc-head" }, h("button", { class: "linkish disc-title", onclick: () => entryPanel(k, it.id) }, it.title), h("span", { class: "chips" }, catChip(d, it), statusChip(d, it))),
        it.img ? h("div", { class: "card-thumb" }, docFigure(it.img, it.title, { small: true })) : null,
        h("p", { class: "disc-why" }, it.summary),
        h("div", { class: "row small" }, (it.refs || []).slice(0, 4).map((r) => refLink(r)), (it.coverage || []).slice(0, 3).map((r) => refLink(r)),
          h("button", { class: "btn small", onclick: () => entryPanel(k, it.id) }, "Details, views and sources")));
    }) : h("p", { class: "muted" }, "No entries match."));
  };
  const filters = [...Object.entries(d.categories || {}), ...Object.entries(d.statuses || {}), ...Object.entries(d.stances || {})];
  fill(el,
    h("p", { class: "small" }, h("a", { href: "#/study" }, "← Study")),
    h("h1", {}, T.icon, " ", d.title || T.label),
    d.subtitle ? h("p", { class: "muted" }, d.subtitle) : null,
    h("p", { class: "lead" }, d.intro),
    h("div", { class: "row" },
      h("input", { type: "search", class: "study-search", placeholder: "Filter these entries", value: text, oninput: (e) => { text = e.target.value; draw(); } }),
      filters.length ? h("select", { onchange: (e) => { cat = e.target.value; draw(); } }, h("option", { value: "" }, "All"), filters.map(([key, v]) => h("option", { value: key, selected: cat === key }, v.label))) : null),
    h("p", { class: "small muted" }, `${d.items.length} entries`), list);
  draw();
  const target = location.hash.split("#")[2];
  if (target) entryPanel(k, target);
}

export async function viewHistory() {
  const d = await getJSON("../history.json");
  fill(main(), h("p", { class: "small" }, h("a", { href: "#/study" }, "← Study")), h("h1", {}, "Timeline"), h("p", { class: "lead" }, d.intro),
    h("ul", { class: "timeline" }, d.periods.map((p) => h("li", {}, h("div", { class: "tl-dates" }, p.dates),
      h("div", { class: "tl-body" }, h("h3", {}, p.title), h("p", {}, p.body), p.note ? h("p", { class: "small notice" }, p.note) : null,
        p.refs ? h("p", { class: "small" }, p.refs.map((r, i) => [i ? " · " : "", refLink(r)])) : null)))));
}
export { extLink };

// ------------------------------------------------------------ every scholar and work cited
export async function viewScholars() {
  const el = main();
  fill(el, h("p", { class: "muted" }, "Loading…"));
  const works = new Map();
  for (const k of Object.keys(TABS)) for (const it of (await loadTab(k))?.items || []) for (const s of it.sources || []) {
    if (!s.t) continue;
    const key = `${s.a || ""}|${s.t}`;
    const w = works.get(key) || { ...s, b: undefined, g: undefined, uses: [] };
    if (!w.uses.some(([kk, id]) => kk === k && id === it.id)) w.uses.push([k, it.id, it.title]);
    works.set(key, w);
  }
  const surname = (a) => (a || "").split(/ and |,|\(/)[0].trim().split(" ").slice(-1)[0];
  const list = [...works.values()].sort((x, y) => surname(x.a).localeCompare(surname(y.a)) || (x.y || 0) - (y.y || 0));
  const people = new Set(list.flatMap((w) => (w.a || "").split(/ and |, (?=[A-Z])/).map((p) => p.replace(/\(.*?\)/g, "").trim()).filter(Boolean)));
  const box = h("div");
  const show = (t) => {
    const l = (t || "").toLowerCase();
    const rows = list.filter((w) => !l || `${w.a} ${w.t} ${w.j || ""}`.toLowerCase().includes(l));
    fill(box, h("p", { class: "small muted" }, `${rows.length} shown`), h("ul", { class: "ext-list small biblio" }, rows.map((w) => {
      const li = sourcesList([w]).firstChild;
      li.append(h("details", {}, h("summary", {}, `Cited in ${w.uses.length} ${w.uses.length === 1 ? "entry" : "entries"}`),
        h("ul", {}, w.uses.map(([k, id, title]) => h("li", {}, TABS[k].icon, " ", h("button", { class: "linkish", onclick: () => entryPanel(k, id) }, title), h("span", { class: "muted" }, ` · ${TABS[k].label}`))))));
      return li;
    })));
  };
  fill(el, h("h1", {}, "Scholars and works cited"),
    h("p", {}, `Every entry in Study names its sources. Together they cite ${list.length} books and articles by about ${people.size} scholars, from classical Muslim commentators to today's historians. Each title links to a library search.`),
    h("input", { class: "study-search", type: "search", placeholder: "Filter by name, title or journal (e.g. Déroche, hadith, Arabica)", oninput: (e) => show(e.target.value) }),
    box);
  show("");
}
