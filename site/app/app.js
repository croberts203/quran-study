import { CONFIG } from "./config.js";
import { store } from "./store.js";
import {
  h, $, fill, main, getJSON, D, settings, saveSettings, applySettings, parseRange, covers, surah, SURAHS, setSurahs, fmtRef, refLink,
  parseUserRef, setBibleBooks, bibleLink, openPanel, closePanel, fold, sourcesList, extLink, esc, arNorm, toRasm, AR_DIGITS, hadithLabel,
} from "./util.js";
import { manifest, setManifest, edition, transInfo, arabicText, passageBox, gapNote } from "./quran.js";
import { viewHadith, viewHadithSearch, hadithPanel, hadithChips } from "./hadith.js";
import { TABS, loadTab, verseIndex, entriesFor, entryPanel, viewTab, viewHistory, viewScholars, viewSetTold, viewMustRead } from "./research.js";
import { viewAsk, answerBody, answerTools } from "./ask.js";
import { setUiLang, uiLangDefault, UI_LANGS, t } from "./i18n.js";

let INTROS = {};
let CTX = null;
let KW = {};
let PEOPLE = {};
let ROOTS = null;
const TAFSIRS = [
  ["en-tafisr-ibn-kathir", "Ibn Kathir (d. 1373), abridged English"],
  ["en-al-jalalayn", "Al-Jalalayn (15th century), English"],
  ["en-asbab-al-nuzul-by-al-wahidi", "Al-Wahidi: occasions of revelation (asbab al-nuzul)"],
  ["en-tafsir-maarif-ul-quran", "Ma'arif al-Qur'an (Mufti Muhammad Shafi', 20th century)"],
  ["en-tazkirul-quran", "Tazkirul Quran (Wahiduddin Khan)"],
  ["en-tafsir-ibn-abbas", "Tanwir al-Miqbas, attributed to Ibn 'Abbas"],
  ["en-al-qushairi-tafsir", "Al-Qushayri (Sufi, 11th century)"],
  ["ar-tafsir-al-tabari", "Al-Tabari (d. 923), Arabic"],
  ["ar-tafseer-al-qurtubi", "Al-Qurtubi (d. 1273), Arabic"],
  ["ar-tafsir-muyassar", "Al-Muyassar (simple Arabic)"],
  ["al-qira-at-al-mawsoo-ah-al-qur-aniyyah", "Variant readings of each verse (Arabic encyclopedia)"],
];
const RECITERS = [["Alafasy_128kbps", "Mishary Alafasy"], ["Abdul_Basit_Murattal_192kbps", "Abdul Basit (murattal)"], ["Husary_128kbps", "Mahmoud Khalil al-Husary"], ["Minshawy_Murattal_128kbps", "Al-Minshawi (murattal)"], ["Ghamadi_40kbps", "Saad al-Ghamdi"]];
const PD_LIBRARY = new Set(["eng-georgesale", "eng-johnmedowsrodwe", "eng-edwardhenrypalm", "eng-mohammedmarmadu"]);

// ============================================================ routing
const routes = {
  read: viewRead, surahs: viewSurahs, search: viewSearch, hadith: viewHadith, hadithsearch: viewHadithSearch, study: viewStudy, t: viewTab,
  history: viewHistory, compare: viewCompare, full: viewFull, topic: viewTopic, ask: viewAsk, plans: viewPlans, saved: viewSaved, settings: viewSettings, about: viewAbout,
  hard: () => viewTab(["hard"]), firsts: () => viewTab(["firsts"]), translations: viewTranslations, scholars: () => viewScholars(), mustread: () => viewMustRead(), settold: () => viewSetTold(), accuracy: () => { viewTranslations(); setTimeout(() => document.getElementById("accuracy")?.scrollIntoView(), 50); },
};
function route() {
  const raw = location.hash.slice(2) || "read";
  const [path, qs] = raw.split("#")[0].split("?");
  const [name, ...parts] = path.split("/");
  const fn = routes[name] || viewRead;
  document.querySelectorAll(".tabs a").forEach((a) => {
    const r = a.dataset.r;
    a.classList.toggle("active", r === name || (r === "study" && name === "t" && !["hard", "firsts"].includes(parts[0])) || (r === "hard" && name === "t" && parts[0] === "hard") || (r === "firsts" && name === "t" && parts[0] === "firsts") || (r === "settings" && ["plans", "saved", "about", "search", "surahs", "translations"].includes(name)) || (r === "read" && name === "full") || (r === "study" && ["topic", "mustread", "scholars", "history", "settold"].includes(name)) || (r === "hadith" && name === "hadithsearch"));
  });
  closePanel();
  stopAudio();
  window.scrollTo(0, 0);
  Promise.resolve(fn(parts, new URLSearchParams(qs || ""))).catch((e) => { console.error(e); fill(main(), h("p", { class: "notice" }, "Something went wrong: ", String(e.message || e))); });
}

// ============================================================ reader
let cur = { s: 1 };
async function viewRead([sArg, vArg]) {
  const s = Math.min(114, Math.max(1, +sArg || +localStorage.getItem("qs:last") || 1));
  const vTarget = +vArg || null;
  localStorage.setItem("qs:last", s);
  cur = { s };
  const S = surah(s);
  const el = main();
  fill(el, h("p", { class: "muted" }, "Loading…"));
  const arId = settings.arabic === "simple" ? "simple" : "uthmani";
  const tids = settings.trans.slice(0, 4);
  const [ar, tl, words, idx, hidx, ...trs] = await Promise.all([
    settings.arabic === "off" ? null : edition(arId), settings.translit ? edition("translit") : null,
    settings.wbw && manifest.words ? getJSON(`${D}words/${s}.json`) : null, verseIndex(), getJSON(`${D}hadith/verses.json`), ...tids.map((t) => edition(t))]);
  const n = S.verses;
  const cols = (settings.arabic !== "off" ? 1 : 0) + tids.length;
  const chap = h("div", { id: "chapter", style: { "--ncols": Math.max(1, cols) } });
  const heads = h("div", { class: "col-heads hide-sm", style: { "--ncols": Math.max(1, cols) } }, h("span"), settings.arabic !== "off" ? h("span", {}, settings.arabic === "rasm" ? "Skeleton (no dots)" : "Arabic") : null, tids.map((t) => h("span", {}, transInfo(t).short)));
  if (s !== 1 && s !== 9) chap.append(h("div", { class: "basmala ar", lang: "ar", dir: "rtl" }, arabicText("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ")));
  if (s === 9) chap.append(h("p", { class: "small muted center" }, "Surah 9 is the only surah that does not begin with 'In the name of God'."));
  for (let v = 1; v <= n; v++) {
    const ents = settings.markers ? entriesFor(idx, s, v).filter((e) => !e.cov) : [];
    const hard = ents.some((e) => e.k === "hard");
    const key = `${s}:${v}`;
    const hl = store.get("highlights", key);
    const marks = ents.length ? h("span", { class: "fn-marks" }, dedupe(ents).map((e) => h("button", { class: "fn-mark", style: { color: TABS[e.k].color }, title: `${TABS[e.k].label}: ${e.it.title}`, onclick: () => entryPanel(e.k, e.it.id) }, TABS[e.k].icon))) : null;
    const arCell = settings.arabic === "off" ? null : h("div", { class: "cell ar-cell", lang: "ar", dir: "rtl" },
      words?.[v - 1]?.length && settings.arabic !== "rasm"
        ? h("div", { class: "wbw" }, words[v - 1].map((w, i) => h("button", { class: `w${KW[w.r] || KW["LEM:" + w.l] ? " kw" : ""}`, title: KW[w.r]?.word || KW["LEM:" + w.l]?.word || null, onclick: () => wordPanel(s, v, i, w) },
            h("span", { class: "wt ar" }, settings.arabic === "simple" ? arNorm(w.a) : w.a), w.t && settings.translit ? h("span", { class: "wg tl" }, w.t) : null, w.g ? h("span", { class: "wg" }, w.g) : null)),
          h("span", { class: "ayah-end ar" }, `﴿${AR_DIGITS(v)}﴾`))
        : h("div", { class: "ar ar-line" }, arabicText(ar?.[s - 1]?.[v - 1] || ""), " ", h("span", { class: "ayah-end" }, `﴿${AR_DIGITS(v)}﴾`)),
      tl && !(words?.[v - 1]?.length && settings.arabic !== "rasm") ? h("div", { class: "translit", dir: "ltr" }, tl[s - 1][v - 1]) : null);
    const row = h("div", { class: `verse${hard && settings.hardMarks ? " hard" : ""}${hl ? " hl-" + hl : ""}`, id: `v${v}` },
      h("button", { class: "vnum", onclick: () => versePanel(s, v), title: "Verse tools" }, v, hidx?.[key] ? h("span", { class: "dot", title: "Hadith mention this verse" }, "📜") : null, store.get("notes", key) ? h("span", { class: "dot" }, "✎") : null),
      arCell,
      tids.map((t, i) => { const inf = transInfo(t); const tx = trs[i]?.[s - 1]?.[v - 1]; return h("div", { class: `cell${inf.dir === "rtl" ? " rtl" : ""}`, dir: inf.dir }, tx ? (settings.showAdded ? markAdded(tx) : tx) : gapNote(t, s, v) ? null : h("span", { class: "muted small" }, "—"), gapNote(t, s, v), i === tids.length - 1 ? marks : null); }),
      !tids.length ? marks : null,
      settings.people !== false && words?.[v - 1] ? peopleChips(words[v - 1]) : null);
    chap.append(row);
  }
  const intro = INTROS[s];
  fill(el,
    readerToolbar(s),
    h("div", { class: "surah-head" },
      h("div", { class: "ar surah-ar", lang: "ar", dir: "rtl" }, S.ar),
      h("h1", { class: "ch-title" }, `${s}. ${S.name}`, h("span", { class: "muted" }, ` — ${S.en}`)),
      h("div", { class: "chapter-info" },
        pill("🕋", `${S.type} · setting`, `${n} verses · juz ${S.juz.join(", ")}`, () => settingPanel(s)),
        pill("🧭", `Revelation order ${S.order}`, `Nöldeke: ${S.noldeke} (#${S.nseq})`, () => openPanel("Order of revelation", h("p", {}, `In the traditional Egyptian order this was the ${ordinal(S.order)} surah revealed. Theodor Nöldeke's chronology places it in the ${S.noldeke} period (${ordinal(S.nseq)} in his sequence).`), h("p", {}, h("a", { href: "#/surahs?sort=noldeke" }, "List the surahs in Nöldeke's order →")))),
        pill("📖", "Commentary", TAFSIRS.find((t) => t[0] === settings.tafsir)?.[1].split(",")[0] || "", () => versePanel(s, 1, "tafsir")),
        pill("▶", "Listen", RECITERS.find((r) => r[0] === settings.reciter)?.[1] || "", () => playSurah(s, 1))),
      intro ? h("p", { class: "in-short" }, intro) : null),
    heads, chap, chapterNav(s));
  if (vTarget) setTimeout(() => { const t = document.getElementById(`v${vTarget}`); if (t) { t.scrollIntoView({ block: "center" }); t.classList.add("flash"); } }, 60);
  enableSwipe(s);
}
function dedupe(ents) { const seen = new Set(); return ents.filter((e) => { const k = e.k + e.it.id; if (seen.has(k)) return false; seen.add(k); return true; }); }
function pill(icon, label, sub, onclick) { return h("button", { class: "info-pill", onclick }, h("span", { class: "ip-icon" }, icon), h("span", {}, h("span", { class: "ip-label" }, label), h("span", { class: "ip-sub" }, sub))); }
const ordinal = (n) => n + (["th", "st", "nd", "rd"][(n % 100 >> 3) ^ 1 && n % 10] || "th");

function readerToolbar(s) {
  const sel = h("select", { "aria-label": "Surah", onchange: (e) => { location.hash = `#/read/${e.target.value}`; } },
    SURAHS.map((x) => h("option", { value: x.n, selected: x.n === s }, `${x.n}. ${x.name} (${x.en})`)));
  const tick = (label, key) => h("label", { class: "chip" }, h("input", { type: "checkbox", checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; saveSettings(); route(); } }), label);
  return h("div", { class: "toolbar" },
    h("div", { class: "nav-row" },
      h("a", { class: "btn", href: s > 1 ? `#/read/${s - 1}` : "#/read/1", title: "Previous surah" }, "‹"), sel,
      h("a", { class: "btn", href: s < 114 ? `#/read/${s + 1}` : "#/read/114", title: "Next surah" }, "›"),
      transPicker(),
      h("details", { class: "picker" }, h("summary", { class: "btn" }, "Display ▾"),
        h("div", { class: "picker-body right" },
          h("label", { class: "picker-item" }, "Arabic: ", h("select", { onchange: (e) => { settings.arabic = e.target.value; saveSettings(); route(); } },
            [["uthmani", "Uthmani script (Madina Mushaf)"], ["simple", "Simple modern spelling"], ["rasm", "Skeleton: no dots or vowels, as in the earliest manuscripts"], ["off", "Hide Arabic"]].map(([k, l]) => h("option", { value: k, selected: settings.arabic === k }, l)))),
          h("div", { class: "chips" }, tick("Word by word", "wbw"), tick("Transliteration", "translit"), tick("Research markers", "markers"), tick("Mark difficult passages", "hardMarks"), tick("People and places", "people"), tick("Highlight words translators add", "showAdded")),
          h("p", { class: "small" }, h("a", { href: `#/full/${s}` }, "Read as continuous text (full-page mode)")),
          h("label", { class: "picker-item" }, "Commentary: ", h("select", { onchange: (e) => { settings.tafsir = e.target.value; saveSettings(); } }, TAFSIRS.map(([k, l]) => h("option", { value: k, selected: settings.tafsir === k }, l)))),
          h("label", { class: "picker-item" }, "Reciter: ", h("select", { onchange: (e) => { settings.reciter = e.target.value; saveSettings(); } }, RECITERS.map(([k, l]) => h("option", { value: k, selected: settings.reciter === k }, l)))),
          h("label", { class: "picker-item" }, "Arabic size ", h("input", { type: "range", min: 20, max: 48, value: settings.arFs, oninput: (e) => { settings.arFs = +e.target.value; saveSettings(); } })),
          h("label", { class: "picker-item" }, "Text size ", h("input", { type: "range", min: 14, max: 26, value: settings.fs, oninput: (e) => { settings.fs = +e.target.value; saveSettings(); } })),
          h("p", { class: "small" }, h("a", { href: "#/settings" }, "Colour key and more settings"))))));
}

function transPicker() {
  const body = h("div", { class: "picker-body" });
  const draw = () => {
    const groups = {};
    for (const t of [...manifest.translations, ...settings.extra]) (groups[t.lang] ||= []).push(t);
    const LANG = { en: "English", ar: "Arabic commentary", ur: "Urdu", id: "Indonesian", tr: "Turkish", fr: "French", de: "German", es: "Spanish", pt: "Portuguese", it: "Italian", nl: "Dutch", ru: "Russian", fa: "Persian", bn: "Bengali", hi: "Hindi", ms: "Malay", zh: "Chinese", sw: "Swahili", sq: "Albanian", bs: "Bosnian" };
    fill(body, h("p", { class: "small muted" }, "Choose up to four translations to show beside the Arabic."),
      Object.entries(groups).map(([lg, ts]) => h("div", { class: "picker-group" }, h("div", { class: "picker-lang" }, LANG[lg] || lg),
        ts.map((t) => h("label", { class: "picker-item" }, h("input", { type: "checkbox", checked: settings.trans.includes(t.id), onchange: (e) => {
          settings.trans = e.target.checked ? [...settings.trans, t.id].slice(-4) : settings.trans.filter((x) => x !== t.id); saveSettings(); route();
        } }), h("span", {}, h("b", {}, t.short), " ", h("span", { class: "small muted" }, t.name, t.who ? ` · ${t.who}` : "")))))),
      fold("Add a translation from the online library (about 450 editions in 90 languages)", libraryBox()),
      h("p", { class: "small" }, h("a", { href: "#/translations" }, "Which translation should I use?")));
  };
  draw();
  return h("details", { class: "picker" }, h("summary", { class: "btn" }, "Translations ▾"), body);
}
function libraryBox() {
  const res = h("div", { class: "lib-results" });
  const input = h("input", { type: "search", placeholder: "Language or translator" });
  let eds = null;
  const go = async () => {
    eds ||= await fetch("https://cdn.jsdelivr.net/gh/fawazahmed0/quran-api@1/editions.json").then((r) => r.json()).catch(() => ({}));
    const t = input.value.toLowerCase();
    // Only texts distributed for free use (Tanzil, QuranEnc, King Fahd Complex) or out of copyright.
    const ok = Object.values(eds).filter((e) => (/tanzil|quranenc|qurancomplex/.test(e.source || "") || PD_LIBRARY.has(e.name)) && !/_la|_lad|-la$|-lad$/.test(e.name) && !manifest.translations.some((m) => m.edition === e.name))
      .filter((e) => !t || `${e.language} ${e.author}`.toLowerCase().includes(t)).slice(0, 60);
    fill(res, ok.map((e) => h("div", { class: "picker-item" }, h("button", { class: "btn small", onclick: () => {
      const id = e.name.replace(/-/g, "_");
      if (!settings.extra.some((x) => x.id === id)) settings.extra.push({ id, edition: e.name, short: e.author.split(" ").slice(-1)[0], name: e.author, lang: e.language.toLowerCase().slice(0, 2), dir: e.direction || "ltr" });
      settings.trans = [...settings.trans, id].slice(-4); saveSettings(); route();
    } }, "Add"), ` ${e.language}: ${e.author}`)), !ok.length ? h("p", { class: "small muted" }, "Nothing found.") : null);
  };
  input.addEventListener("input", () => { clearTimeout(input._t); input._t = setTimeout(go, 250); });
  setTimeout(go, 0);
  return h("div", {}, input, res, h("p", { class: "tiny muted" }, "Library texts load from the fawazahmed0/quran-api collection and need an internet connection. Only freely distributed and out-of-copyright translations are listed."));
}

function chapterNav(s) {
  return h("div", { class: "chapter-nav" },
    s > 1 ? h("a", { class: "btn", href: `#/read/${s - 1}` }, "← ", surah(s - 1).name) : h("span"),
    s < 114 ? h("a", { class: "btn", href: `#/read/${s + 1}` }, surah(s + 1).name, " →") : h("span"));
}
function enableSwipe(s) {
  const el = $("#chapter"); if (!el) return;
  let x0 = null, y0 = null;
  el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener("touchend", (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 90 && Math.abs(dy) < 40) location.hash = `#/read/${Math.min(114, Math.max(1, s + (dx < 0 ? 1 : -1)))}`;
    x0 = null;
  }, { passive: true });
}

// ============================================================ verse panel
async function versePanel(s, v, focus) {
  const key = `${s}:${v}`;
  const [ar, idx, hidx, ms, relS, tr] = await Promise.all([edition("uthmani"), verseIndex(), getJSON(`${D}hadith/verses.json`), loadTab("manuscripts"),
    manifest.related ? getJSON(`${D}related/${s}.json`) : null, edition(settings.trans[0] || "eng_ummmuhammad")]);
  const related = relS?.[v - 1] || [];
  const ents = dedupe(entriesFor(idx, s, v).filter((e) => !e.cov));
  const earliest = (ms?.items || []).filter((m) => (m.coverage || []).some((r) => covers(r, s, v))).sort((a, b) => a.rank - b.rank);
  const tafsirBox = h("div", { class: "commentary-text" }, h("p", { class: "muted" }, "Loading commentary…"));
  const tsel = h("select", { onchange: (e) => { settings.tafsir = e.target.value; saveSettings(); loadTafsir(s, v, tafsirBox); } }, TAFSIRS.map(([k, l]) => h("option", { value: k, selected: settings.tafsir === k }, l)));
  const note = h("textarea", { rows: 3, placeholder: "Your note on this verse", oninput: (e) => store.set("notes", key, e.target.value) }, store.get("notes", key) || "");
  const body = openPanel(fmtRef(key),
    h("p", { class: "ar verse-quote", lang: "ar", dir: "rtl" }, ar?.[s - 1]?.[v - 1] || ""),
    h("div", { class: "row" },
      h("button", { class: "btn small", onclick: () => playSurah(s, v, true) }, "▶ Listen"),
      h("button", { class: "btn small", onclick: (e) => { const on = !store.get("bookmarks", key); store.set("bookmarks", key, on ? { t: Date.now() } : null); e.target.textContent = on ? "★ Bookmarked" : "☆ Bookmark"; } }, store.get("bookmarks", key) ? "★ Bookmarked" : "☆ Bookmark"),
      h("a", { class: "btn small", href: `#/compare/${s}/${v}` }, "Compare translations"),
      h("button", { class: "btn small", onclick: async () => { const t = await edition(settings.trans[0] || "eng_ummmuhammad"); navigator.clipboard?.writeText(`${ar[s - 1][v - 1]}\n${t?.[s - 1]?.[v - 1] || ""}\n— Quran ${key}`); } }, "Copy")),
    h("div", { class: "hl-row" }, "Highlight: ", ["yellow", "green", "blue", "pink", "orange"].map((c) => h("button", { class: `swatch hl-${c}`, title: c, onclick: () => { store.set("highlights", key, store.get("highlights", key) === c ? null : c); route(); } })),
      h("button", { class: "btn small", onclick: () => { store.set("highlights", key, null); route(); } }, "Clear")),
    note,
    ents.length ? h("div", {}, h("h3", {}, "Research on this verse"), h("ul", { class: "xrefs" }, ents.map((e) => h("li", {}, h("span", { style: { color: TABS[e.k].color } }, TABS[e.k].icon, " "), h("button", { class: "linkish", onclick: () => entryPanel(e.k, e.it.id) }, e.it.title), h("span", { class: "small muted" }, ` · ${TABS[e.k].label}`))))) : null,
    h("h3", {}, "Oldest copies"),
    earliest.length ? h("ul", {}, earliest.map((m) => h("li", {}, h("button", { class: "linkish", onclick: () => entryPanel("manuscripts", m.id) }, m.title), h("div", { class: "small muted" }, m.date)))) : h("p", { class: "small muted" }, "None of the manuscripts described in this app covers this verse."),
    h("p", { class: "small" }, extLink(`https://corpuscoranicum.de/en/verse-navigator/sura/${s}/verse/${v}`, "Manuscripts and variant readings for this verse (Corpus Coranicum)")),
    hidx?.[key]?.length ? h("div", {}, h("h3", {}, "Hadith that quote this verse"), hadithChips(hidx[key])) : null,
    related.length ? h("div", {}, h("h3", {}, "Related verses"), h("ul", { class: "xrefs" }, related.map(([r]) => { const [rs, rv] = r.split(":").map(Number);
      return h("li", {}, refLink(r), " ", h("span", { class: "small" }, (tr?.[rs - 1]?.[rv - 1] || "").slice(0, 140) + ((tr?.[rs - 1]?.[rv - 1] || "").length > 140 ? "…" : ""))); })),
      h("p", { class: "tiny muted" }, "Verses that share this verse's rarer Arabic words and phrases, found automatically.")) : null,
    h("h3", {}, "Commentary (tafsir)"), tsel, tafsirBox,
    h("p", { class: "small muted" }, "Classical commentaries give the traditional Muslim reading, including stories of why a verse was revealed. For what historians say, see the research entries above."),
    h("p", { class: "small" }, extLink(`https://corpus.quran.com/wordbyword.jsp?chapter=${s}&verse=${v}`, "Grammar (Quranic Arabic Corpus)"), " · ", extLink(`https://quran.com/${s}/${v}`, "quran.com")));
  loadTafsir(s, v, tafsirBox);
  if (focus === "tafsir") tafsirBox.scrollIntoView({ block: "start" });
  return body;
}
const tafCache = new Map();
async function loadTafsir(s, v, box) {
  const slug = settings.tafsir;
  const url = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${s}.json`;
  if (!tafCache.has(url)) tafCache.set(url, fetch(url).then((r) => r.ok ? r.json() : null).catch(() => null));
  const d = await tafCache.get(url);
  const list = Array.isArray(d) ? d : d?.ayahs || [];
  let hit = list.find((x) => +x.ayah === v);
  if (!hit) hit = list.filter((x) => +x.ayah < v).sort((a, b) => b.ayah - a.ayah)[0];
  const isAr = slug.startsWith("ar-") || !slug.startsWith("en-");
  fill(box, hit?.text ? [hit.ayah !== v ? h("p", { class: "small muted" }, `This commentary treats verses ${hit.ayah}–${v} together.`) : null,
    h("div", { dir: isAr ? "rtl" : "ltr", lang: isAr ? "ar" : "en", class: isAr ? "ar tafsir-ar" : "" }, hit.text.split(/\n+/).filter((p) => p.trim()).slice(0, 60).map((p) => h("p", {}, p.trim()))),
    h("p", { class: "tiny muted" }, "From the spa5k/tafsir_api collection (sourced from quran.com).")]
    : h("p", { class: "muted small" }, d ? "This commentary has no note on this verse." : "Couldn't load the commentary — it needs an internet connection."));
}

// ============================================================ word panel
const POS = { N: "noun", PN: "proper noun", ADJ: "adjective", V: "verb", PRON: "pronoun", DEM: "demonstrative", REL: "relative pronoun", P: "preposition", CONJ: "conjunction", NEG: "negative particle", DET: "the (definite article)", INTG: "question particle", T: "time adverb", LOC: "place adverb", ACC: "particle", REM: "resumption", CIRC: "circumstantial", EMPH: "emphasis", PRP: "purpose", SUB: "subordinating", COND: "conditional", VOC: "vocative", INL: "Quranic initials", ANS: "answer", CERT: "certainty", FUT: "future", PRO: "prohibition", IMPV: "imperative", PERF: "perfect (past)", IMPF: "imperfect (present)", NOM: "nominative", ACC_: "accusative", GEN: "genitive", M: "masculine", F: "feminine", MS: "masculine singular", FS: "feminine singular", MP: "masculine plural", FP: "feminine plural", MD: "masculine dual", FD: "feminine dual", ACT: "active", PASS: "passive", PCPL: "participle", VN: "verbal noun", INDEF: "indefinite", "1S": "I", "1P": "we", "2MS": "you (m.)", "2FS": "you (f.)", "2MP": "you (pl.)", "3MS": "he", "3FS": "she", "3MP": "they (m.)", "3FP": "they (f.)", "3D": "they two" };
function decodeFeat(tag, feats) {
  const parts = feats.split("|").filter((f) => !/^(ROOT|LEM|SP|MOOD):/.test(f) && f !== "PREF" && f !== "SUFF");
  const vf = feats.match(/\((I{1,3}|IV|V|VI{0,3}|IX|X|XI{0,2})\)/)?.[1];
  return [POS[tag] || tag, ...parts.map((p) => p === "ACC" ? "accusative" : POS[p] || (/^\(/.test(p) ? `form ${vf}` : p.toLowerCase()))].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
}
async function wordPanel(s, v, i, w) {
  ROOTS ||= await getJSON(`${D}roots.json`);
  const occ = (w.r && ROOTS?.roots?.[w.r]) || [];
  const lemOcc = (w.l && ROOTS?.lemmas?.[w.l]) || [];
  const verses = [...new Set(occ.map((o) => o.split(":").slice(0, 2).join(":")))];
  const list = h("ol", { class: "occ" });
  const showOcc = async (arr) => {
    const tr = await edition(settings.trans[0] || "eng_ummmuhammad");
    fill(list, arr.slice(0, 150).map((r) => { const [a, b] = r.split(":"); return h("li", { class: r === `${s}:${v}` ? "current" : "" }, refLink(r, r), " ", h("span", { class: "small" }, (tr?.[a - 1]?.[b - 1] || "").slice(0, 140))); }),
      arr.length > 150 ? h("li", { class: "muted small" }, `…and ${arr.length - 150} more`) : null);
  };
  openPanel("Word study",
    h("p", { class: "ar word-big", lang: "ar", dir: "rtl" }, w.a),
    h("dl", { class: "word-facts" },
      w.t ? [h("dt", {}, "Sounds like"), h("dd", {}, w.t)] : null,
      w.g ? [h("dt", {}, "Meaning here"), h("dd", { class: "gloss" }, w.g)] : null,
      w.r ? [h("dt", {}, "Root"), h("dd", {}, h("span", { class: "ar", lang: "ar" }, w.r.split("").join(" ")), ` · ${occ.length} uses in ${verses.length} verses`)] : null,
      w.l ? [h("dt", {}, "Dictionary form"), h("dd", {}, h("span", { class: "ar", lang: "ar" }, w.l), ` · ${lemOcc.length} uses`)] : null,
      h("dt", {}, "Grammar"), h("dd", {}, (w.m || []).map(([f, t, fe], k) => h("div", { class: "small" }, h("span", { class: "ar", lang: "ar" }, f), " — ", decodeFeat(t, fe))))),
    (KW[w.r] || KW["LEM:" + w.l]) ? kwBox(KW[w.r] || KW["LEM:" + w.l]) : null,
    PEOPLE[w.l] ? h("p", {}, h("button", { class: "btn small", onclick: () => personPanel(w.l) }, `About ${PEOPLE[w.l][0]} →`)) : null,
    w.r ? h("div", { class: "row" }, h("button", { class: "btn small", onclick: () => showOcc(verses) }, "Every verse with this root"), w.l ? h("button", { class: "btn small", onclick: () => showOcc([...new Set(lemOcc.map((o) => o.split(":").slice(0, 2).join(":")))]) }, "Only this word") : null) : null,
    list,
    h("p", { class: "small" }, extLink(`https://corpus.quran.com/wordmorphology.jsp?location=(${s}:${v}:${i + 1})`, "Full analysis (Quranic Arabic Corpus)"), " · ", w.r ? extLink(`https://ejtaal.net/aa/#q=${encodeURIComponent(w.r)}`, "Arabic dictionaries (Lane's Lexicon…)") : null),
    h("p", { class: "tiny muted" }, "Morphology: Quranic Arabic Corpus (Kais Dukes, University of Leeds), GNU GPL. Word meanings: quran.com."));
  if (w.r) showOcc(verses);
}

// ============================================================ audio
const audio = new Audio();
let playing = null;
function stopAudio() { audio.pause(); playing = null; document.querySelectorAll(".verse.reading").forEach((e) => e.classList.remove("reading")); $("#player")?.remove(); }
function playSurah(s, v, single = false) {
  stopAudio();
  playing = { s, v, single };
  const bar = h("div", { id: "player", class: "player" }, h("span", { class: "small" }, "▶ ", RECITERS.find((r) => r[0] === settings.reciter)?.[1], " · ", h("b", { id: "pl-ref" }, `${s}:${v}`)),
    h("button", { class: "btn small", onclick: () => (audio.paused ? audio.play() : audio.pause()) }, "⏯"), h("button", { class: "btn small", onclick: stopAudio }, "■ Stop"));
  document.body.append(bar);
  playVerse();
}
function playVerse() {
  if (!playing) return;
  const { s, v } = playing;
  document.querySelectorAll(".verse.reading").forEach((e) => e.classList.remove("reading"));
  const row = document.getElementById(`v${v}`);
  if (row && cur.s === s) { row.classList.add("reading"); row.scrollIntoView({ block: "center", behavior: "smooth" }); }
  const r = $("#pl-ref"); if (r) r.textContent = `${s}:${v}`;
  audio.src = `https://everyayah.com/data/${settings.reciter}/${String(s).padStart(3, "0")}${String(v).padStart(3, "0")}.mp3`;
  audio.play().catch(() => {});
}
audio.addEventListener("ended", () => {
  if (!playing) return;
  if (playing.single || playing.v >= surah(playing.s).verses) { stopAudio(); return; }
  playing.v++; playVerse();
});

// ============================================================ surah list
function viewSurahs(_p, q) {
  let sort = q?.get("sort") || "mushaf", type = "";
  const list = h("div");
  const draw = () => {
    let rows = SURAHS.filter((x) => !type || x.type === type);
    if (sort === "egypt") rows = [...rows].sort((a, b) => a.order - b.order);
    if (sort === "noldeke") rows = [...rows].sort((a, b) => a.nseq - b.nseq);
    let lastPer = "";
    fill(list, h("table", { class: "xsection narrow" }, h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Surah"), h("th", {}, "Verses"), h("th", {}, "Place"), h("th", {}, sort === "noldeke" ? "Nöldeke" : "Revealed"))),
      h("tbody", {}, rows.flatMap((x) => {
        const head = sort === "noldeke" && x.noldeke !== lastPer ? [h("tr", {}, h("th", { colspan: 5 }, (lastPer = x.noldeke)))] : [];
        return [...head, h("tr", {}, h("td", {}, x.n), h("td", {}, h("a", { href: `#/read/${x.n}` }, x.name), h("span", { class: "muted small" }, ` ${x.en}`), " ", h("span", { class: "ar small", lang: "ar" }, x.ar)),
          h("td", {}, x.verses), h("td", {}, x.type), h("td", {}, sort === "noldeke" ? `${x.nseq}` : `${x.order}`))];
      }))));
  };
  fill(main(), h("h1", {}, "All 114 surahs"),
    h("div", { class: "row" }, h("label", {}, "Order: ", h("select", { onchange: (e) => { sort = e.target.value; draw(); } },
      [["mushaf", "As printed (by length)"], ["egypt", "Traditional order of revelation"], ["noldeke", "Nöldeke's chronology"]].map(([k, l]) => h("option", { value: k, selected: sort === k }, l)))),
      h("label", {}, "Show: ", h("select", { onchange: (e) => { type = e.target.value; draw(); } }, h("option", { value: "" }, "All"), h("option", {}, "Meccan"), h("option", {}, "Medinan")))),
    h("p", { class: "small muted" }, "The printed Quran arranges surahs roughly from longest to shortest, not in the order they were revealed. The traditional order comes from Muslim scholarship (the Cairo edition of 1924); Nöldeke's from his study of style (1860)."),
    list);
  draw();
}

// ============================================================ search
async function viewSearch(_p, q) {
  const term = (q?.get("q") || "").trim();
  const tid = q?.get("t") || settings.trans[0] || "eng_ummmuhammad";
  const el = main();
  const form = h("form", { class: "search-form", onsubmit: (e) => { e.preventDefault(); const f = new FormData(e.target); location.hash = `#/search?q=${encodeURIComponent(f.get("q"))}&t=${f.get("t")}`; } },
    h("input", { type: "search", name: "q", value: term, placeholder: "Words, \"a phrase\", Arabic, root:رحم or 2:255", required: true }),
    h("select", { name: "t" }, [...manifest.translations, ...settings.extra].map((t) => h("option", { value: t.id, selected: t.id === tid }, t.short))),
    h("button", { class: "btn primary" }, "Search"));
  fill(el, h("h1", {}, "Search the Quran"), form, h("p", { class: "small muted" }, "Search the chosen translation, or type Arabic to search the Arabic (vowels and hamza forms are ignored). Use root:كتب to find every word from a root. For hadith, use the Hadith tab."));
  if (!term) return;
  const ref = parseUserRef(term);
  if (ref && /\d/.test(term)) { location.hash = `#/read/${ref.s}${ref.v ? "/" + ref.v : ""}`; return; }
  const out = h("div"); el.append(out);
  fill(out, h("p", { class: "muted" }, "Searching…"));
  let hits = [];
  const rootM = term.match(/^root:\s*(.+)$/i);
  const [simple, tr] = await Promise.all([edition("simple"), edition(tid)]);
  if (rootM) {
    ROOTS ||= await getJSON(`${D}roots.json`);
    const r = rootM[1].replace(/\s+/g, "");
    hits = [...new Set((ROOTS?.roots?.[r] || []).map((o) => o.split(":").slice(0, 2).join(":")))].map((k) => k.split(":").map(Number));
  } else if (/[\u0600-\u06FF]/.test(term)) {
    const t = arNorm(term);
    simple.forEach((ch, si) => ch.forEach((txt, vi) => { if (arNorm(txt).includes(t)) hits.push([si + 1, vi + 1]); }));
  } else {
    const phrase = term.match(/^"(.+)"$/)?.[1]?.toLowerCase();
    const words = term.toLowerCase().split(/\s+/);
    tr?.forEach((ch, si) => ch.forEach((txt, vi) => { const l = (txt || "").toLowerCase(); if (phrase ? l.includes(phrase) : words.every((w) => l.includes(w))) hits.push([si + 1, vi + 1]); }));
  }
  const re = /[\u0600-\u06FF]/.test(term) || rootM ? null : new RegExp(`(${(term.match(/^"(.+)"$/)?.[1] ? [term.slice(1, -1)] : term.split(/\s+/)).map(esc).join("|")})`, "gi");
  const ar = await edition("uthmani");
  fill(out, h("p", {}, `${hits.length} verses.`), h("ul", { class: "saved" }, hits.slice(0, 300).map(([s, v]) => h("li", {}, refLink(`${s}:${v}`),
    h("div", { class: "ar small-ar", lang: "ar", dir: "rtl" }, ar[s - 1][v - 1]),
    h("div", {}, re ? (tr[s - 1][v - 1] || "").split(re).map((p, i) => i % 2 ? h("mark", {}, p) : p) : tr[s - 1][v - 1])))),
    hits.length > 300 ? h("p", { class: "small muted" }, "Showing the first 300.") : null);
}

// ============================================================ compare one verse
async function viewCompare([sArg, vArg]) {
  const s = +sArg || 1, v = +vArg || 1;
  const el = main();
  fill(el, h("p", { class: "muted" }, "Loading…"));
  const [ar, words, bias] = await Promise.all([edition("uthmani"), manifest.words ? getJSON(`${D}words/${s}.json`) : null, loadTab("bias")]);
  const all = [...manifest.translations, ...settings.extra];
  const texts = await Promise.all(all.map((t) => edition(t.id)));
  const notes = (bias?.items || []).filter((it) => (it.refs || []).some((r) => covers(r, s, v)));
  const box = h("form", { class: "row", onsubmit: (e) => { e.preventDefault(); const r = parseUserRef(new FormData(e.target).get("r")); if (r) location.hash = `#/compare/${r.s}/${r.v || 1}`; } },
    h("input", { name: "r", type: "search", placeholder: "Another verse, e.g. 4:34", value: `${s}:${v}` }), h("button", { class: "btn" }, "Compare"));
  fill(el, h("h1", {}, "Compare translations: ", fmtRef(`${s}:${v}`)), box,
    h("p", { class: "ar verse-quote", lang: "ar", dir: "rtl" }, ar[s - 1][v - 1]),
    words?.[v - 1] ? h("div", { class: "wbw", dir: "rtl" }, words[v - 1].map((w, i) => h("button", { class: `w${KW[w.r] || KW["LEM:" + w.l] ? " kw" : ""}`, title: KW[w.r]?.word || KW["LEM:" + w.l]?.word || null, onclick: () => wordPanel(s, v, i, w) }, h("span", { class: "wt ar" }, w.a), w.g ? h("span", { class: "wg" }, w.g) : null))) : null,
    notes.length ? h("div", { class: "notice" }, h("b", {}, "Translation choices in this verse: "), notes.map((n) => h("div", {}, h("button", { class: "linkish", onclick: () => entryPanel("bias", n.id) }, n.title), h("p", { class: "small" }, n.summary)))) : null,
    h("p", { class: "small muted" }, "Words in [brackets] or (parentheses) are added by the translator and are not in the Arabic."),
    h("table", { class: "xsection narrow" }, h("tbody", {}, all.map((t, i) => h("tr", {}, h("td", {}, h("b", {}, t.short), h("div", { class: "tiny muted" }, t.name, t.approach ? ` · ${t.approach}` : "")),
      h("td", { dir: t.dir }, texts[i]?.[s - 1]?.[v - 1] || !gapNote(t.id, s, v) ? markAdded(texts[i]?.[s - 1]?.[v - 1] || "—") : null, gapNote(t.id, s, v), faithBadge(t, s, v)))))),
    h("div", { class: "chapter-nav" }, h("a", { class: "btn", href: `#/compare/${s}/${Math.max(1, v - 1)}` }, "← previous verse"), h("a", { class: "btn", href: `#/read/${s}/${v}` }, "Read in context"), h("a", { class: "btn", href: `#/compare/${s}/${Math.min(surah(s).verses, v + 1)}` }, "next verse →")));
}
// The build tests each English translation's own text of the documented problem verses (translation-bias.json).
function faithBadge(t, s, v) {
  if (!t.faith) return null;
  const ref = `${s}:${v}`;
  const tested = (BIAS_TESTED ||= new Set((manifest.biasTests || []).map((x) => x.ref)));
  if (!tested.has(ref)) return null;
  const f = t.faith.flags.filter((x) => x.ref === ref);
  return f.length ? h("div", { class: "small faith-bad" }, "⚠ ", f.map((x) => x.label).join("; "), " ", h("button", { class: "linkish", onclick: () => entryPanel("bias", f[0].id) }, "why ›"))
    : h("div", { class: "small faith-ok" }, "✓ keeps to the Arabic here");
}
let BIAS_TESTED = null;
function markAdded(t) { return t.split(/(\[[^\]]*\]|\([^)]*\))/).map((p, i) => i % 2 ? h("mark", { class: "vs-add" }, p) : p); }

async function viewTranslations() {
  const guide = await getJSON("../translations-guide.json");
  const tById = Object.fromEntries(manifest.translations.map((t) => [t.id, t]));
  const groups = { "word-for-word": "Word for word", literal: "Literal", literary: "Literary", interpretive: "Interpretive", dynamic: "Plain modern English", "commentary-in-text": "Commentary added in the text", commentary: "Commentary" };
  const en = manifest.translations.filter((t) => t.lang === "en");
  fill(main(), h("h1", {}, "Which translation?"),
    h("p", { class: "lead" }, "No translation is the Quran itself: Muslims regard only the Arabic as the Quran, and translations are 'interpretations of its meaning'. They differ in how literal they are and in how much of a particular school of interpretation they add."),
    guide ? [h("h2", { id: "reliable" }, "Which English translations are most reliable?"), h("p", {}, guide.intro),
      h("table", { class: "xsection narrow" }, h("tbody", {}, guide.picks.map(([k, v]) => h("tr", {}, h("td", {}, h("b", {}, k)), h("td", {}, v))))),
      h("div", { class: "cards" }, guide.items.map((g) => { const t = g.tid && tById[g.tid]; return h("div", { class: "card" },
        h("strong", {}, g.name), h("div", { class: "muted small" }, `${g.year} · ${g.who} · ${g.approach}`),
        h("p", { class: "small" }, g.summary),
        h("p", { class: "small" }, h("b", {}, "Strengths: "), g.good), h("p", { class: "small" }, h("b", {}, "Watch for: "), g.watch),
        h("p", { class: "small" }, h("b", {}, "Verdict: "), g.best),
        t?.faith ? h("p", { class: "small" }, h("span", { class: t.faith.kept / t.faith.tested < 0.75 ? "faith-bad" : "faith-ok" }, `Kept to the Arabic in ${t.faith.kept} of ${t.faith.tested} tested verses`), " · ", h("a", { href: "#/compare/1/7" }, "compare in this app ›")) : h("p", { class: "small muted" }, g.inApp ? "" : "Not in this app (under copyright)."),
        h("details", { class: "small" }, h("summary", {}, "Sources"), sourcesList(g.sources))); })),
      h("details", {}, h("summary", {}, "Studies of English Quran translations"), sourcesList(guide.sources))] : null,
    h("h2", {}, "Quick guide to the translations in this app"),
    h("ul", {}, h("li", {}, h("b", {}, "Closest to the Arabic: "), "Arberry (a non-Muslim Cambridge scholar), Daryabadi, Itani, Pickthall, and the Literal edition."),
      h("li", {}, h("b", {}, "Easy to read with explanations in brackets: "), "Sahih International. Its brackets are marked in Compare."),
      h("li", {}, h("b", {}, "Adds the most interpretation: "), "Hilali & Khan (Saudi Salafi), which inserts commentary into the text — see ", h("a", { href: "#/t/bias" }, "Translation choices"), "."),
      h("li", {}, h("b", {}, "Historic non-Muslim translations: "), "Sale (1734), Rodwell (1861, rearranged in chronological order), Palmer (1880).")),
    h("h2", { id: "accuracy" }, "How faithful is my translation?"),
    h("p", {}, "The research lists ", h("a", { href: "#/t/bias" }, "places where translations add to or slant the Arabic"), ". The app checks each English translation's own text of those verses and counts how often it keeps to what the Arabic says. Tap a score to see where a translation adds something."),
    h("table", { class: "xsection narrow" }, h("thead", {}, h("tr", {}, h("th", {}, "Translation"), h("th", {}, "Keeps to the Arabic"), h("th", {}, "Approach"), h("th", {}, "Words added in brackets"), h("th", {}, "Translator"))),
      h("tbody", {}, [...en].sort((a, b) => (b.faith ? b.faith.kept / b.faith.tested : -1) - (a.faith ? a.faith.kept / a.faith.tested : -1) || a.addedPct - b.addedPct).map((t) => h("tr", {},
        h("td", {}, h("b", {}, t.short), h("div", { class: "small" }, t.name)),
        h("td", {}, t.faith ? h("details", {}, h("summary", { class: t.faith.kept === t.faith.tested ? "faith-ok" : t.faith.kept / t.faith.tested < 0.75 ? "faith-bad" : "" }, `${t.faith.kept} of ${t.faith.tested}`),
          t.faith.flags.length ? h("ul", { class: "small" }, t.faith.flags.map((f) => h("li", {}, h("a", { href: `#/compare/${f.ref.replace(":", "/")}` }, f.ref), ": ", f.label, " ", h("button", { class: "linkish", onclick: () => entryPanel("bias", f.id) }, "why ›")))) : h("p", { class: "small" }, "No additions found in the tested verses.")) : "—"),
        h("td", {}, groups[t.approach] || t.approach), h("td", {}, t.addedPct != null ? `${t.addedPct}%` : "—"), h("td", { class: "small" }, t.who))))),
    h("p", { class: "small muted" }, "Keeps to the Arabic: of the verses tested, how many this translation renders without adding the documented interpretation. The test is small and only looks for the known additions, so a perfect score means 'no known slant found', not 'flawless'. Entries where scholars disagree about the Arabic itself (such as 3:7 or Allah/God) are not scored."),
    h("p", { class: "small muted" }, "Words added in brackets: the share of the translation's words that appear inside [ ] or ( ), i.e. that the translator marks as added to the Arabic. Some translators add words without marking them, so a low figure does not by itself mean a literal translation."),
    h("p", { class: "small muted" }, "Commercial translations (Abdel Haleem, The Study Quran, Dawood, Khattab's The Clear Quran) are not included because they are under copyright."));
}

// ============================================================ study hub
async function viewStudy(_p, q) {
  const groups = {};
  for (const [k, t] of Object.entries(TABS)) (groups[t.q] ||= []).push([k, t]);
  const counts = Object.fromEntries(await Promise.all(Object.keys(TABS).map(async (k) => [k, (await loadTab(k))?.items?.length || 0])));
  const term = q?.get("q") || "";
  const results = h("div");
  const search = async (t) => {
    if (!t) { fill(results); return; }
    const l = t.toLowerCase(); const out = [];
    for (const k of Object.keys(TABS)) for (const it of (await loadTab(k))?.items || []) if (JSON.stringify(it).toLowerCase().includes(l)) out.push([k, it]);
    fill(results, h("ul", { class: "xrefs" }, out.slice(0, 40).map(([k, it]) => h("li", {}, TABS[k].icon, " ", h("button", { class: "linkish", onclick: () => entryPanel(k, it.id) }, it.title), h("span", { class: "small muted" }, ` · ${TABS[k].label}`)))), !out.length ? h("p", { class: "muted" }, "Nothing found.") : null);
  };
  fill(main(), h("h1", {}, "Study"),
    startHere(),
    h("div", { class: "row" }, h("input", { class: "study-search", type: "search", value: term, placeholder: "Search all the research (e.g. Jesus, Uthman, 4:34, Ibn Mas'ud)", oninput: (e) => { clearTimeout(search._t); search._t = setTimeout(() => search(e.target.value), 200); } })),
    results,
    Object.entries(groups).map(([gq, ts]) => h("section", { class: "study-section" }, h("h2", {}, gq),
      h("div", { class: "study-grid" }, ts.map(([k, t]) => h("a", { class: "card study-card", href: `#/t/${k}` }, h("span", { class: "study-icon", style: { color: t.color } }, t.icon), h("span", {}, h("b", {}, t.label), h("div", { class: "small muted" }, `${counts[k]} entries`))))))),
    h("section", { class: "study-section" }, h("h2", {}, "Background"), h("div", { class: "study-grid" },
      h("a", { class: "card study-card", href: "#/topic" }, h("span", { class: "study-icon" }, "🧩"), h("span", {}, h("b", {}, "Topic study"), h("div", { class: "small muted" }, "Every verse on a subject, sorted into affirms and negates"))),
      h("a", { class: "card study-card", href: "#/history" }, h("span", { class: "study-icon" }, "⏳"), h("span", {}, h("b", {}, "Timeline"), h("div", { class: "small muted" }, "Periods with historians' views, archaeology, the Arabic script and how the text came down"))),
      h("a", { class: "card study-card", href: "#/surahs" }, h("span", { class: "study-icon" }, "🧭"), h("span", {}, h("b", {}, "The surahs in order of revelation"), h("div", { class: "small muted" }, "Traditional and Nöldeke chronologies"))),
      h("a", { class: "card study-card", href: "#/hadith" }, h("span", { class: "study-icon" }, "📜"), h("span", {}, h("b", {}, "Hadith collections"), h("div", { class: "small muted" }, "Nine collections with grades"))),
      h("a", { class: "card study-card", href: "#/settold" }, h("span", { class: "study-icon" }, "🕰"), h("span", {}, h("b", {}, "When each story is set vs when it was told"), h("div", { class: "small muted" }, "Prophets' stories, earlier written versions and the Quran on one timeline"))),
      h("a", { class: "card study-card", href: "/hebrew-bible-nt-quran.html" }, h("span", { class: "study-icon" }, "⚖"), h("span", {}, h("b", {}, "Hebrew Bible vs New Testament vs Quran"), h("div", { class: "small muted" }, "33 topics in one table: same, partly or different"))),
      h("a", { class: "card study-card", href: "#/mustread" }, h("span", { class: "study-icon" }, "📗"), h("span", {}, h("b", {}, "Must read"), h("div", { class: "small muted" }, "Seventeen books to read next, and where to start"))),
      h("a", { class: "card study-card", href: "#/scholars" }, h("span", { class: "study-icon" }, "🎓"), h("span", {}, h("b", {}, "Scholars and works cited"), h("div", { class: "small muted" }, "Every book and article the research draws on"))),
      h("a", { class: "card study-card", href: "#/translations" }, h("span", { class: "study-icon" }, "🌐"), h("span", {}, h("b", {}, "Which translation?"), h("div", { class: "small muted" }, "The most reliable English translations, and how faithful each is"))),
      h("a", { class: "card study-card", href: "https://biblestruth.com", target: "_blank", rel: "noopener" }, h("span", { class: "study-icon" }, "✡✝"), h("span", {}, h("b", {}, "Bible Sources (biblestruth.com)"), h("div", { class: "small muted" }, "The sister site: the Bible in Hebrew and Greek, with the same kind of research"))))),
    h("p", { class: "small muted" }, "Sources are published scholarship: classical Muslim scholars, modern Muslim scholars and academic historians. Wikipedia is not used as a source."));
  if (term) search(term);
}
function startHere() {
  if (settings.startHidden) return h("p", { class: "small" }, h("button", { class: "linkish", onclick: () => { settings.startHidden = false; saveSettings(); route(); } }, "Show the 'how to use this app' guide"));
  return h("div", { class: "card start-here" }, h("div", { class: "row space" }, h("h2", {}, "How to use this app"), h("button", { class: "icon", title: "Hide", onclick: () => { settings.startHidden = true; saveSettings(); route(); } }, "✕")),
    h("ol", { class: "steps" },
      h("li", {}, h("b", {}, "Read"), " any surah in Arabic with up to four translations; tap a word for its root and grammar."),
      h("li", {}, h("b", {}, "Tap a verse number"), " for commentary, hadith that quote it, its oldest manuscript, notes and highlights."),
      h("li", {}, h("b", {}, "Coloured symbols"), " beside a verse open research about it (variants, parallels, difficult passages…)."),
      h("li", {}, h("b", {}, "Study"), " collects the research by question; every entry gives the traditional view, the academic view and sources."),
      h("li", {}, h("b", {}, "Ask"), " a question in your own words; answers cite the Quran, hadith and this app's research.")));
}

// ============================================================ plans
const PLANS = {
  juz30: { name: "The whole Quran in 30 days (a juz a day)", days: () => juzDays() },
  surah114: { name: "A surah a day (114 days)", days: () => SURAHS.map((x) => [`${x.n}:1-${x.n}:${x.verses}`]) },
  noldeke: { name: "In order of revelation (Nöldeke), 60 days", days: () => spread([...SURAHS].sort((a, b) => a.nseq - b.nseq), 60) },
  egypt: { name: "In the traditional order of revelation, 60 days", days: () => spread([...SURAHS].sort((a, b) => a.order - b.order), 60) },
  short: { name: "The short Meccan surahs (juz 30), 14 days", days: () => spread(SURAHS.filter((x) => x.n >= 78), 14) },
};
let JUZ = [];
function juzDays() {
  return JUZ.map((start, i) => { const end = JUZ[i + 1]; if (!end) return [`${start}-114:6`]; const [s, v] = end.split(":").map(Number); const prev = v > 1 ? `${s}:${v - 1}` : `${s - 1}:${surah(s - 1).verses}`; return [`${start}-${prev}`]; });
}
function spread(list, days) {
  const total = list.reduce((a, x) => a + x.verses, 0), per = total / days; const out = []; let acc = 0, day = [];
  for (const x of list) { day.push(`${x.n}:1-${x.n}:${x.verses}`); acc += x.verses; if (acc >= per * (out.length + 1) && out.length < days - 1) { out.push(day); day = []; } }
  if (day.length) out.push(day);
  return out;
}
function viewPlans([id]) {
  if (!id) {
    fill(main(), h("h1", {}, "Reading plans"), h("ul", { class: "cards" }, Object.entries(PLANS).map(([k, p]) => {
      const done = Object.keys(store.get("plans", k) || {}).length, n = p.days().length;
      return h("li", { class: "card" }, h("h3", {}, h("a", { href: `#/plans/${k}` }, p.name)), h("progress", { max: n, value: done }), h("div", { class: "small muted" }, `${done} of ${n} days`));
    })));
    return;
  }
  const p = PLANS[id]; const prog = store.get("plans", id) || {}; const days = p.days();
  const next = days.findIndex((_, i) => !prog[i]);
  fill(main(), h("p", { class: "small" }, h("a", { href: "#/plans" }, "← Plans")), h("h1", {}, p.name),
    h("ol", { class: "plan-days" }, days.map((refs, i) => h("li", { class: `${prog[i] ? "done" : ""}${i === next ? " today" : ""}` },
      h("label", {}, h("input", { type: "checkbox", checked: !!prog[i], onchange: (e) => { const pp = { ...(store.get("plans", id) || {}) }; if (e.target.checked) pp[i] = 1; else delete pp[i]; store.set("plans", id, pp); } }), ` Day ${i + 1}: `),
      refs.map((r, j) => [j ? ", " : "", refLink(r, shortRange(r))])))));
}
function shortRange(r) { const x = parseRange(r); if (!x) return r; if (x.s === x.s2 && x.v === 1 && x.v2 === surah(x.s).verses) return surah(x.s).name; return fmtRef(r); }

// ============================================================ saved
function viewSaved() {
  const notes = Object.entries(store.all("notes")), bms = Object.entries(store.all("bookmarks")), hls = Object.entries(store.all("highlights")), vds = Object.entries(store.all("verdicts")), ans = Object.entries(store.all("answers")).filter(([, r]) => r.v?.a).sort((a, b) => b[0] - a[0]);
  const sortRef = (a, b) => { const [x1, y1] = a[0].split(":").map(Number), [x2, y2] = b[0].split(":").map(Number); return x1 - x2 || y1 - y2; };
  const refOrHadith = (k) => k.startsWith("h:") ? h("button", { class: "linkish", onclick: () => hadithPanel(k.slice(2)) }, hadithLabel(k.slice(2))) : refLink(k);
  fill(main(), h("h1", {}, "Saved"),
    h("h2", {}, "Bookmarks"), bms.length ? h("ul", { class: "saved" }, bms.map(([k]) => h("li", {}, refOrHadith(k)))) : h("p", { class: "muted" }, "None yet. Tap a verse number, then Bookmark."),
    h("h2", {}, "Notes"), notes.length ? h("ul", { class: "saved" }, notes.sort(sortRef).map(([k, r]) => h("li", {}, refLink(k), h("div", { class: "note-body" }, r.v)))) : h("p", { class: "muted" }, "None yet."),
    h("h2", {}, "Highlights"), hls.length ? h("ul", { class: "saved" }, hls.sort(sortRef).map(([k, r]) => h("li", { class: `hl-${r.v}` }, refLink(k)))) : h("p", { class: "muted" }, "None yet."),
    h("h2", {}, "Your verdicts"), vds.length ? h("ul", { class: "saved" }, vds.map(([k, r]) => { const [tab, id] = k.split(":"); return h("li", {}, h("button", { class: "linkish", onclick: () => entryPanel(tab, id) }, `${TABS[tab]?.label || tab}: ${id}`), ` — ${r.v}`); })) : h("p", { class: "muted" }, "None yet."),
    h("h2", {}, "Saved answers"), ans.length ? ans.map(([k, r]) => h("details", { class: "saved-ans" }, h("summary", {}, h("span", { "data-noi18n": true }, r.v.q)),
      answerBody(r.v), answerTools({ ...r.v, key: k }, { onDelete: () => { if (confirm(t("Delete this saved answer?"))) store.set("answers", k, null); } }))) : h("p", { class: "muted" }, "None yet. Tap ☆ Save under an answer in Ask a question."),
    h("h2", {}, "Backup"), h("div", { class: "row" },
      h("button", { class: "btn", onclick: () => { const a = h("a", { href: URL.createObjectURL(new Blob([store.exportJSON()], { type: "application/json" })), download: "quran-sources-backup.json" }); a.click(); } }, "Download backup"),
      h("label", { class: "btn" }, "Restore from file", h("input", { type: "file", accept: ".json", hidden: true, onchange: async (e) => { store.importJSON(await e.target.files[0].text()); route(); } }))),
    store.cloudEnabled ? syncBox() : h("p", { class: "small muted" }, "Everything is saved in this browser. Use Download backup to move it to another device."));
}
function syncBox() {
  if (store.user) return h("p", {}, `Signed in as ${store.user.email}; your notes sync across devices. `, h("button", { class: "btn small", onclick: () => store.signOut() }, "Sign out"));
  return h("form", { class: "row", onsubmit: async (e) => { e.preventDefault(); await store.signIn(new FormData(e.target).get("email")); e.target.replaceWith(h("p", {}, "Check your email for a sign-in link.")); } },
    h("input", { type: "email", name: "email", placeholder: "Email to sync across devices", required: true }), h("button", { class: "btn" }, "Send sign-in link"));
}

// ============================================================ settings & about
function viewSettings() {
  fill(main(), h("h1", {}, "More"),
    h("div", { class: "study-grid" },
      [["#/surahs", "🧭", "All surahs", "In printed or revelation order"], ["#/search", "🔎", "Search", "Words, Arabic, roots, references"], ["#/plans", "🗓", "Reading plans", "Juz a day, order of revelation…"], ["#/saved", "★", "Saved", "Notes, bookmarks, highlights, answers, backup"], ["#/translations", "🌐", "Which translation?", ""], ["#/about", "ℹ", "About this app", "Sources, licences, build status"]]
        .map(([href, i, t, s]) => h("a", { class: "card study-card", href }, h("span", { class: "study-icon" }, i), h("span", {}, h("b", {}, t), h("div", { class: "small muted" }, s))))),
    h("h2", {}, "Appearance"),
    h("div", { class: "row" }, "Interface language: ", h("select", { onchange: (e) => { settings.uiLang = e.target.value; saveSettings(); location.reload(); } },
      UI_LANGS.map(([k, l]) => h("option", { value: k, selected: (settings.uiLang || uiLangDefault()) === k }, l)))),
    h("div", { class: "row" }, "Theme: ", ["auto", "light", "sepia", "dark"].map((t) => h("button", { class: `chip${settings.theme === t ? " on" : ""}`, onclick: () => { settings.theme = t; saveSettings(); route(); } }, t))),
    h("h2", {}, "Colour key"),
    h("div", { class: "color-key" }, Object.entries(TABS).map(([k, t]) => h("div", { class: "ck-row" }, h("span", { class: "ck-sw", style: { background: t.color } }), h("span", {}, t.icon, " ", h("a", { href: `#/t/${k}` }, t.label)))),
      h("div", { class: "ck-row" }, h("span", { class: "ck-sw", style: { background: "#b33a3a" } }), h("span", {}, "Red bar beside a verse: a difficult passage (turn off under Display)")),
      h("div", { class: "ck-row" }, h("span", { class: "ck-sw" }, "📜"), h("span", {}, "Under a verse number: hadith quote this verse"))),
    h("h2", {}, "Video tour"), h("p", {}, h("a", { href: "../tour.html" }, "▶ Watch the narrated tour of every feature"), " (7 minutes)."),
    h("h2", {}, "Sister site"), h("p", {}, extLink("https://biblestruth.com", "Bible Sources — biblestruth.com"), ": the Hebrew Bible, the Septuagint and the New Testament with the same kind of scholarship."));
}
function viewAbout() {
  fill(main(), h("h1", {}, "About Quran Sources"),
    h("p", {}, "A free study tool for the Quran and hadith, with what Muslim scholars and academic historians say about each passage. It takes no side: each entry gives the traditional Muslim view and the academic view, with sources. Part of CDR Studios, alongside ", extLink("https://biblestruth.com", "biblestruth.com"), "."),
    h("p", {}, "Contact: ", h("a", { href: "mailto:contact@quransources.com" }, "contact@quransources.com")),
    h("h2", {}, "Data and licences"),
    h("ul", {},
      h("li", {}, "Quran text (Hafs, Madina Mushaf) and translations: Tanzil.net and the King Fahd Complex via the fawazahmed0/quran-api collection. Translations are used under the terms their distributors give for free, non-commercial use, with attribution."),
      h("li", {}, "Morphology, roots and lemmas: Quranic Arabic Corpus, University of Leeds (GNU GPL)."),
      h("li", {}, "Word-by-word English: quran.com."),
      h("li", {}, "Hadith collections and grades: the fawazahmed0/hadith-api collection; numbering follows sunnah.com."),
      h("li", {}, "Commentaries: the spa5k/tafsir_api collection (from quran.com), loaded on demand."),
      h("li", {}, "Recitations: everyayah.com."),
      h("li", {}, "Research entries: written for this app from the academic works cited in each entry.")),
    h("h2", {}, "This build"),
    h("p", { class: "small" }, `Built ${manifest.built || "—"} · ${manifest.translations.length} translations · ${(manifest.hadith || []).length} hadith collections · word-by-word English for ${manifest.wbwEnglish || 0} of 114 surahs`),
    manifest.errors?.length ? h("div", { class: "notice" }, h("b", {}, "Some data could not be downloaded: "), h("ul", {}, manifest.errors.map((e) => h("li", { class: "small" }, e)))) : null,
    h("p", { class: "small" }, h("a", { href: "../privacy.html" }, "Privacy")));
}

// ============================================================ boot
function setupQuick() {
  const form = $("#quick");
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) {
    const mic = h("button", { type: "button", class: "mic", title: "Search by voice", "aria-label": "Search by voice" }, "🎤");
    mic.addEventListener("click", () => {
      const rec = new SR(); rec.lang = navigator.language || "en-US"; rec.interimResults = false;
      mic.classList.add("on");
      rec.onresult = (e) => { form.q.value = e.results[0][0].transcript; form.requestSubmit(); };
      rec.onend = () => mic.classList.remove("on");
      rec.onerror = () => { mic.classList.remove("on"); mic.title = "Microphone blocked — allow it in your browser's site settings."; };
      rec.start();
    });
    form.append(mic);
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = form.q.value.trim(); if (!q) return;
    const r = parseUserRef(q);
    if (r) location.hash = `#/read/${r.s}${r.v ? "/" + r.v : ""}`;
    else if (/\?$/.test(q) || /^(who|what|when|where|why|how|did|does|do|is|are|was|were|can|explain)\b/i.test(q)) location.hash = `#/ask?q=${encodeURIComponent(q)}`;
    else location.hash = `#/search?q=${encodeURIComponent(q)}`;
    form.q.value = ""; form.q.blur();
  });
}
async function boot() {
  applySettings();
  setUiLang(settings.uiLang || uiLangDefault());
  const [m, sd, intros, bible, kw, ppl] = await Promise.all([getJSON(`${D}manifest.json`), getJSON(`${D}surahs.json`), getJSON("../surah-intros.json"), getJSON("../books.json"), getJSON("../keywords.json"), getJSON("../people.json")]);
  KW = kw || {}; PEOPLE = ppl || {};
  setManifest(m);
  if (!sd) { fill(main(), h("div", { class: "notice" }, h("h2", {}, "The Quran data hasn't been built yet."), h("p", {}, "Run the 'Build data and deploy' workflow on GitHub (see README)."))); return; }
  setSurahs(sd.surahs); JUZ = sd.juz; INTROS = intros || {}; setBibleBooks(bible || []);
  settings.trans = settings.trans.filter((t) => manifest.translations.some((x) => x.id === t) || settings.extra.some((x) => x.id === t));
  if (!settings.trans.length && manifest.translations.length) settings.trans = [manifest.translations[0].id];
  setupQuick();
  store.init();
  store.onChange(() => { if (location.hash.startsWith("#/saved")) route(); });
  window.addEventListener("hashchange", route);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });
  route();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}
boot();
export { route, CONFIG };

// ============================================================ key words, people, full text, topic
function kwBox(k) {
  return h("div", { class: "kw-box" }, h("b", {}, k.word), h("p", { class: "small" }, k.note), k.context ? h("p", { class: "small muted" }, k.context) : null,
    k.scholars?.length ? h("ul", { class: "small" }, k.scholars.map((x) => h("li", {}, x))) : null);
}
const KIND_COLOR = { prophet: "#2b6a8a", place: "#5b6b2b", people: "#8a5a2b", angel: "#6a5acd", person: "#7a3d8a" };
function peopleChips(ws) {
  const seen = new Set(); const out = [];
  for (const w of ws) if (PEOPLE[w.l] && !seen.has(w.l)) { seen.add(w.l); out.push(h("button", { class: "hchip", style: { "--hc": KIND_COLOR[PEOPLE[w.l][1]] || "#555" }, onclick: () => personPanel(w.l) }, PEOPLE[w.l][0])); }
  return out.length ? h("div", { class: "hist-chips" }, out) : null;
}
async function personPanel(lem) {
  const [en, kind, bible, note] = PEOPLE[lem];
  ROOTS ||= await getJSON(`${D}roots.json`);
  const vs = [...new Set((ROOTS?.lemmas?.[lem] || []).map((o) => o.split(":").slice(0, 2).join(":")))];
  const tr = await edition(settings.trans[0] || "eng_ummmuhammad");
  const idx = await verseIndex();
  const key = en.split(/[ (]/)[0].toLowerCase();
  const research = dedupe(idx.filter((e) => vs.some((r) => { const [a, b] = r.split(":").map(Number); return covers(e.x, a, b); }) && JSON.stringify(e.it).toLowerCase().includes(key)));
  openPanel(en, h("p", { class: "ar word-big", lang: "ar", dir: "rtl" }, lem), h("p", { class: "muted small" }, kind, ` · named in ${vs.length} verses`), note ? h("p", {}, note) : null,
    bible ? h("p", {}, "In the Bible: ", bibleLink(bible)) : null,
    research.length ? h("div", {}, h("h4", {}, "Research"), h("ul", { class: "xrefs" }, research.slice(0, 12).map((e) => h("li", {}, TABS[e.k].icon, " ", h("button", { class: "linkish", onclick: () => entryPanel(e.k, e.it.id) }, e.it.title))))) : null,
    h("h4", {}, "Verses"), h("ol", { class: "occ" }, vs.slice(0, 200).map((r) => { const [a, b] = r.split(":"); return h("li", {}, refLink(r, r), " ", h("span", { class: "small" }, (tr?.[a - 1]?.[b - 1] || "").slice(0, 150))); })));
}
async function viewFull([sArg]) {
  const s = Math.min(114, Math.max(1, +sArg || 1)); const S = surah(s);
  const [ar, tr] = await Promise.all([edition(settings.arabic === "simple" ? "simple" : "uthmani"), edition(settings.trans[0] || "eng_ummmuhammad")]);
  const showEng = settings.fullEnglish !== false;
  fill(main(), h("div", { class: "toolbar" }, h("div", { class: "nav-row" },
      h("a", { class: "btn", href: `#/full/${Math.max(1, s - 1)}` }, "‹"),
      h("select", { onchange: (e) => { location.hash = `#/full/${e.target.value}`; } }, SURAHS.map((x) => h("option", { value: x.n, selected: x.n === s }, `${x.n}. ${x.name}`))),
      h("a", { class: "btn", href: `#/full/${Math.min(114, s + 1)}` }, "›"),
      h("label", { class: "chip" }, h("input", { type: "checkbox", checked: showEng, onchange: (e) => { settings.fullEnglish = e.target.checked; saveSettings(); route(); } }), transInfo(settings.trans[0] || "eng_ummmuhammad").short),
      h("button", { class: "btn", onclick: () => playSurah(s, 1) }, "▶ Listen"),
      h("a", { class: "btn", href: `#/read/${s}` }, "Verse by verse"))),
    h("h1", { class: "full-title" }, h("span", { class: "ar", lang: "ar" }, S.ar), h("br"), `${s}. ${S.name} — ${S.en}`),
    s !== 1 && s !== 9 ? h("div", { class: "basmala ar", dir: "rtl" }, arabicText("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ")) : null,
    h("div", { class: "full-text ar", lang: "ar", dir: "rtl" }, ar[s - 1].map((t, i) => h("span", { class: "fv", id: `v${i + 1}` }, arabicText(t), " ", h("button", { class: "fvn ayah-end", onclick: () => versePanel(s, i + 1) }, `﴿${AR_DIGITS(i + 1)}﴾`), " "))),
    showEng ? h("div", { class: "full-eng" }, tr[s - 1].map((t, i) => h("span", {}, h("sup", { class: "fvn" }, i + 1), " ", t, " "))) : null);
}
async function viewTopic(_p, q) {
  const term = (q?.get("q") || "").trim();
  const tid = settings.trans[0] || "eng_ummmuhammad";
  const form = h("form", { class: "search-form", onsubmit: (e) => { e.preventDefault(); location.hash = `#/topic?q=${encodeURIComponent(new FormData(e.target).get("q"))}`; } },
    h("input", { type: "search", name: "q", value: term, placeholder: "A subject: mercy, wine, Jesus, women, fighting, forgiveness…", required: true }), h("button", { class: "btn primary" }, "Study this topic"));
  fill(main(), h("p", { class: "small" }, h("a", { href: "#/study" }, "← Study")), h("h1", {}, "Topic study"),
    h("p", { class: "lead" }, "Type a subject. The app gathers every verse that mentions it in your first translation, finds the Arabic roots behind it, sorts the verses into those that affirm it and those that negate or forbid it, and pulls in the research entries on the subject."), form);
  if (!term) return;
  const out = h("div"); main().append(out); fill(out, h("p", { class: "muted" }, "Gathering…"));
  const tr = await edition(tid);
  const t = term.toLowerCase(); const stem = t.replace(/(ies|es|s|ing|ed)$/, "") || t;
  const re = new RegExp(`\\b(${esc(stem)}\\w*)`, "gi");
  const test = (txt) => { re.lastIndex = 0; const ok = re.test(txt); re.lastIndex = 0; return ok; };
  const hits = [];
  tr.forEach((ch, si) => ch.forEach((txt, vi) => { if (txt && test(txt)) hits.push([si + 1, vi + 1, txt]); }));
  const NEG = /\b(not|no|never|nor|none|neither|without|forbid\w*|prohibit\w*|unlawful)\b/i;
  const neg = (txt) => { re.lastIndex = 0; const m = re.exec(txt); re.lastIndex = 0; const i = m ? m.index : 0; return NEG.test(txt.slice(Math.max(0, i - 60), i + 40)); };
  const rootCount = {};
  if (manifest.words) {
    const bySurah = [...new Set(hits.map((x) => x[0]))].slice(0, 60);
    await Promise.all(bySurah.map(async (s) => { const ws = await getJSON(`${D}words/${s}.json`); for (const [hs, hv] of hits) if (hs === s) for (const w of ws?.[hv - 1] || []) if (w.r && w.g && w.g.toLowerCase().includes(stem)) rootCount[w.r] = (rootCount[w.r] || 0) + 1; }));
  }
  const roots = Object.entries(rootCount).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const idx = await verseIndex();
  const wre = new RegExp(`\\b${esc(t)}`, "i");
  const research = dedupe(idx.filter((e) => wre.test(JSON.stringify(e.it)))).slice(0, 15);
  const aff = hits.filter((x) => !neg(x[2])), ng = hits.filter((x) => neg(x[2]));
  const row = ([s, v, txt]) => h("li", {}, refLink(`${s}:${v}`), " ", h("span", {}, txt.split(re).map((p, i) => i % 2 ? h("mark", { class: "topic-term" }, p) : p)));
  fill(out,
    h("p", {}, `${hits.length} verses mention “${term}” in ${transInfo(tid).short}.`),
    roots.length ? h("div", { class: "kw-box" }, h("b", {}, "Arabic roots behind the word: "), roots.map(([r, n]) => [h("a", { class: "ar", lang: "ar", href: `#/search?q=root:${encodeURIComponent(r)}` }, r.split("").join(" ")), ` (${n}) `, KW[r] ? h("span", { class: "small" }, `— ${KW[r].word} `) : null, " "])) : null,
    research.length ? h("div", {}, h("h2", {}, "Research on this topic"), h("ul", { class: "xrefs" }, research.map((e) => h("li", {}, TABS[e.k].icon, " ", h("button", { class: "linkish", onclick: () => entryPanel(e.k, e.it.id) }, e.it.title), h("span", { class: "small muted" }, ` · ${TABS[e.k].label}`))))) : null,
    h("div", { class: "pair" },
      h("div", {}, h("h2", {}, h("span", { class: "pol aff" }, "Affirms"), ` ${aff.length}`), h("ul", { class: "pairs" }, aff.slice(0, 150).map(row))),
      h("div", {}, h("h2", {}, h("span", { class: "pol neg" }, "Negates or forbids"), ` ${ng.length}`), h("ul", { class: "pairs" }, ng.slice(0, 150).map(row)))),
    h("p", { class: "small muted" }, "Sorting is automatic (it looks for words like 'not', 'never' or 'forbidden' near the topic word), so check each verse in context."));
}

async function settingPanel(s) {
  CTX ||= await getJSON("../surah-context.json");
  const S = surah(s); const per = CTX?.periods?.[S.noldeke];
  openPanel(`Setting: ${S.name}`,
    h("dl", { class: "w5" },
      h("dt", {}, "Printed label"), h("dd", {}, `${S.type} (Cairo edition, 1924)`),
      h("dt", {}, "Traditional order"), h("dd", {}, `${ordinal(S.order)} of 114 surahs revealed`),
      h("dt", {}, "Nöldeke period"), h("dd", {}, `${S.noldeke}${per ? ` (${per.dates})` : ""} · ${ordinal(S.nseq)} in his sequence`)),
    h("h3", {}, "This surah"), h("p", {}, CTX?.surahs?.[s] || INTROS[s] || ""),
    per ? h("div", { class: "card ctx-card" }, h("h3", {}, `${per.title} period, ${per.dates}`), h("p", {}, per.body), h("ul", { class: "small" }, per.sources.map((x) => h("li", {}, x)))) : null,
    h("p", { class: "small muted" }, CTX?.intro || ""),
    h("p", { class: "small" }, h("a", { href: "#/t/composition", onclick: closePanel }, "How historians date the surahs →"), " · ", h("a", { href: "#/history", onclick: closePanel }, "Timeline →")),
    sourcesList((CTX?.sources || []).map((t) => ({ t }))));
}
