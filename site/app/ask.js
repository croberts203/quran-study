// "Ask a question": searches the app's research, the Quran and hadith first, then
// (through the site's AI proxy) writes an answer that cites what it found.
import { h, fill, main, getJSON, D, settings, CONFIG, parseRange, fmtRef, refLink, hadithLabel, surah, correctionBox } from "./util.js";
import { store } from "./store.js";
import { edition, manifest } from "./quran.js";
import { TABS, loadTab, entryPanel } from "./research.js";
import { hadithPanel } from "./hadith.js";

const SYSTEM = `You are QuranFacts, the assistant of Quran Sources (quransources.com), a neutral study site for the Quran and hadith, sister site of biblestruth.com.
Rules:
- Be impartial and respectful to Muslims and non-Muslims alike. For contested questions give the traditional Muslim view(s) and the view of academic historians, clearly labelled, without taking sides.
- Base answers on the LIBRARY ENTRIES, VERSE TEXTS and HADITH provided; cite library entries as [1], [2]… matching their numbers. Quote verses with their reference (e.g. 2:255) and hadith with collection and number (e.g. Bukhari 4986).
- When a user proposes that a verse or hadith foretold something, give the Arabic of the verse, a translation, the historical context of when and why it was said (who, to whom, what was happening), how classical commentators read it, and what historians say.
- Use only reputable academic scholarship (university historians and their published works) for historical claims; do not cite apologetics or polemic websites. If you mention Wikipedia, warn that it should be verified.
- Say plainly when evidence is uncertain or disputed. Never invent hadith numbers, verse wording or sources; if unsure, say so.
- Answer in the language the user writes in (for example Spanish), quoting the Quran in Arabic plus a translation in that language.
- Keep answers clear and well organised, with short headings where useful.`;

let INDEX = null;
async function buildIndex() {
  if (INDEX) return INDEX;
  INDEX = [];
  for (const k of Object.keys(TABS)) {
    const d = await loadTab(k);
    for (const it of d?.items || []) INDEX.push({ k, id: it.id, kind: TABS[k].label, title: it.title, text: [it.summary, ...(it.details || []), ...(it.readings || []), ...(it.explanations || []), ...(it.views || []).map((v) => `${v.who}: ${v.text}`), it.before, (it.sources || []).map((s) => `${s.a}, ${s.t} (${s.y})`).join("; ")].filter(Boolean).join(" "), refs: it.refs || [], hadith: it.hadith || [] });
  }
  return INDEX;
}
const STOP = new Set("the a an of and or to in on is are was were did does do what who why how when where which that this it be by for with about from as at quran koran islam muslim muslims say says said".split(" "));
function score(doc, words, refs) {
  const t = (doc.title + " " + doc.text).toLowerCase();
  let s = 0;
  for (const w of words) { if (doc.title.toLowerCase().includes(w)) s += 3; if (t.includes(w)) s += 1; }
  for (const r of refs) if (doc.refs.some((x) => { const a = parseRange(x); return a && a.s === r.s && (!r.v || (r.v >= a.v && r.v <= a.v2) || a.s !== a.s2); })) s += 6;
  return s;
}
function refsIn(q) {
  const out = [];
  for (const m of q.matchAll(/\b(\d{1,3})\s*:\s*(\d{1,3})\b/g)) if (+m[1] >= 1 && +m[1] <= 114) out.push({ s: +m[1], v: +m[2] });
  return out.slice(0, 4);
}
async function verseContext(refs) {
  if (!refs.length) return "";
  const [ar, tr] = await Promise.all([edition("uthmani"), edition(settings.trans[0] || "eng_ummmuhammad")]);
  return refs.map(({ s, v }) => { const lines = []; for (let x = Math.max(1, v - 2); x <= v + 2; x++) if (ar[s - 1][x - 1]) lines.push(`${s}:${x} ${ar[s - 1][x - 1]}\n   ${tr?.[s - 1]?.[x - 1] || ""}`); return lines.join("\n"); }).join("\n\n");
}
async function quranHits(words) {
  if (!words.length) return [];
  const tr = await edition(settings.trans[0] || "eng_ummmuhammad");
  const hits = [];
  tr?.forEach((ch, s) => ch.forEach((t, v) => { const l = (t || "").toLowerCase(); const n = words.filter((w) => l.includes(w)).length; if (n >= Math.max(1, Math.ceil(words.length * 0.6))) hits.push([n, s + 1, v + 1, t]); }));
  return hits.sort((a, b) => b[0] - a[0]).slice(0, 8);
}

// ------------------------------------------------------------ drawing an answer
// A small Markdown reader. It goes line by line, so text straight after a heading, an
// introduction above a list, numbered lists, quotations and tables all keep their words.
const RX = { head: /^\s*(#{1,6})\s+(.*)$/, ul: /^\s*[-*•]\s+(.*)$/, ol: /^\s*(\d{1,3})[.)]\s+(.*)$/, quote: /^\s*>\s?(.*)$/, rule: /^\s*([-*_])(\s*\1){2,}\s*$/, row: /^\s*\|(.*)\|\s*$/ };
export function mdLite(text, docs = []) {
  const out = [], lines = String(text).replace(/\r/g, "").split("\n");
  let i = 0;
  const take = (rx) => { const got = []; while (i < lines.length && rx.test(lines[i]) && !RX.rule.test(lines[i])) got.push(lines[i++]); return got; };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim() || RX.rule.test(l)) { i++; continue; }
    const m = l.match(RX.head);
    if (m) { out.push(h(m[1].length < 3 ? "h3" : "h4", {}, inline(m[2].replace(/\s+#+$/, ""), docs))); i++; continue; }
    if (RX.quote.test(l)) { out.push(h("blockquote", { class: "ai-quote" }, mdLite(take(RX.quote).map((x) => x.match(RX.quote)[1]).join("\n"), docs))); continue; }
    if (RX.row.test(l)) {
      const rows = take(RX.row).map((x) => x.match(RX.row)[1].split("|").map((c) => c.trim()));
      const head = rows[1]?.every((c) => /^:?-+:?$/.test(c)) ? rows[0] : null;
      out.push(h("div", { class: "table-wrap" }, h("table", { class: "ai-table" },
        head ? h("thead", {}, h("tr", {}, head.map((c) => h("th", {}, inline(c, docs))))) : null,
        h("tbody", {}, rows.slice(head ? 2 : 0).map((r) => h("tr", {}, r.map((c) => h("td", { dir: "auto" }, inline(c, docs)))))))));
      continue;
    }
    if (RX.ul.test(l) || RX.ol.test(l)) {
      const rx = RX.ul.test(l) ? RX.ul : RX.ol, items = [], start = rx === RX.ol ? l.match(rx)[1] : null;
      while (i < lines.length) {
        const x = lines[i];
        // indented lines belong to the item above; a blank line only ends the list if no item follows
        if (items.length && /^\s{2,}\S/.test(x)) { items[items.length - 1].push(x.replace(/^\s+/, "")); i++; continue; }
        if (rx.test(x) && !RX.rule.test(x)) { const k = x.match(rx); items.push([k[k.length - 1]]); i++; continue; }
        if (!x.trim() && lines[i + 1] !== undefined && (rx.test(lines[i + 1]) || /^\s{2,}\S/.test(lines[i + 1])) && !RX.rule.test(lines[i + 1])) { i++; continue; }
        break;
      }
      out.push(h(rx === RX.ol ? "ol" : "ul", { start }, items.map(([first, ...rest]) => h("li", { dir: "auto" }, inline(first, docs), rest.length ? mdLite(rest.join("\n"), docs) : null))));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !["head", "ul", "ol", "quote", "rule", "row"].some((k) => RX[k].test(lines[i]))) para.push(lines[i++].trim());
    if (para.length) out.push(h("p", { dir: "auto" }, para.flatMap((x, n) => [n ? h("br") : null, inline(x, docs)])));
  }
  return out;
}
const HADITH = { Bukhari: "bukhari", Muslim: "muslim", "Abu Dawud": "abudawud", Tirmidhi: "tirmidhi", "Nasa'i": "nasai", "Ibn Majah": "ibnmajah" };
const openDoc = (d) => () => entryPanel(d.k, d.id);
function inline(t, docs) {
  return t.split(/(\*\*[^*]+\*\*|\*[^*\s](?:[^*]*[^*\s])?\*|\[\d+(?:\s*,\s*\d+)*\]|\b\d{1,3}:\d{1,3}(?:[-–]\d{1,3})?\b|\b(?:Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasa['’]i|Ibn Majah)\s+\d+)/g).map((p) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return h("b", {}, inline(p.slice(2, -2), docs));
    if (/^\*[^*]+\*$/.test(p)) return h("i", {}, inline(p.slice(1, -1), docs));
    const c = p.match(/^\[([\d,\s]+)\]$/);
    if (c) { const ns = c[1].split(",").map((x) => +x); if (ns.every((n) => docs[n - 1])) return ns.map((n) => h("button", { class: "cite", title: docs[n - 1].title, onclick: openDoc(docs[n - 1]) }, String(n))); }
    const r = p.match(/^(\d{1,3}):(\d{1,3})(?:[-–](\d{1,3}))?$/);
    if (r && surah(+r[1]) && +r[2] >= 1 && +r[2] <= surah(+r[1]).verses) return refLink(`${r[1]}:${r[2]}${r[3] ? "-" + r[3] : ""}`, p);
    const hd = p.match(/^(Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasa['’]i|Ibn Majah)\s+(\d+)$/);
    if (hd) return h("button", { class: "linkish", onclick: () => hadithPanel(`${HADITH[hd[1].replace("’", "'")]}:${hd[2]}`) }, p);
    return p;
  });
}

// ------------------------------------------------------------ the conversation
// Kept while the app is open (this browser tab only), so opening a verse from an answer and
// coming back does not lose it. ★ Save keeps an answer on the device until it is deleted.
const SESSION = "quran-sources:ask:v1";
let turns = (() => { try { return (JSON.parse(sessionStorage.getItem(SESSION)) || []).map((x) => (x.a || x.err ? x : { ...x, err: "stopped" })); } catch { return []; } })();
let busy = false, ui = null;
function keepSession() { try { sessionStorage.setItem(SESSION, JSON.stringify(turns.slice(-12).map(({ el, live, ...x }) => x))); } catch { /* full or blocked: memory only */ } }
const slim = (d) => ({ k: d.k, id: d.id, title: d.title });

function plainAnswer(x) {
  return [`Q: ${x.q}`, "", x.a.trim(), "",
    ...(x.docs?.length ? ["Library entries used:", ...x.docs.map((d, i) => `[${i + 1}] ${d.title}`), ""] : []),
    "Written by an AI model (QuranFacts, quransources.com). It can contain mistakes; check the sources."].join("\n");
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older browsers and blocked clipboards */ }
  const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }); ta.value = text;
  document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand("copy"); } catch { /* not supported */ }
  ta.remove(); return ok;
}
export function answerBody(x) {
  return [h("div", { class: "ai-answer" }, mdLite(x.a, x.docs)),
    x.cut ? h("p", { class: "small notice" }, "This answer stopped before it was finished. Ask again, or ask about one part of it.") : null,
    x.docs?.length ? h("div", { class: "ai-sources small" }, h("b", {}, "Library entries used: "), x.docs.map((d, i) => h("div", {}, `[${i + 1}] `, h("button", { class: "linkish", onclick: openDoc(d) }, d.title)))) : null];
}
export function answerTools(x, { onDelete } = {}) {
  const copy = h("button", { class: "btn small", onclick: async () => { copy.textContent = (await copyText(plainAnswer(x))) ? "Copied" : "Could not copy"; setTimeout(() => { copy.textContent = "Copy"; }, 2000); } }, "Copy");
  const isSaved = () => Boolean(store.get("answers", x.key));
  const save = onDelete ? null : h("button", { class: "btn small", "aria-pressed": String(isSaved()), onclick: () => {
    store.set("answers", x.key, isSaved() ? null : { q: x.q, a: x.a, docs: x.docs || [], cut: x.cut || false });
    save.textContent = isSaved() ? "★ Saved" : "☆ Save"; save.setAttribute("aria-pressed", String(isSaved()));
  } }, isSaved() ? "★ Saved" : "☆ Save");
  const del = onDelete ? h("button", { class: "btn small", onclick: onDelete }, "Delete") : null;
  return h("div", { class: "ai-tools" }, h("div", { class: "row" }, save, copy, del),
    correctionBox("QuranFacts answer", "AI answer", { opener: "⚑ Report this answer", heading: "Report this answer", about: x.q.length > 90 ? x.q.slice(0, 90) + "…" : x.q, placeholder: "What is wrong, unfair or offensive in it?",
      note: "The question and the answer are sent with your report.", button: "Send report", done: "✓ Thank you — your report was sent and will be reviewed.",
      attach: `\n\n--- Question ---\n${x.q.slice(0, 500)}\n--- AI answer ---\n${x.a.slice(0, 2300)}` }));
}
function libView(x) {
  return [
    x.docs?.length ? h("div", {}, h("h4", {}, "From this app's research"), x.docs.map((d, i) => h("div", { class: "ai-hit" }, h("button", { class: "linkish", onclick: openDoc(d) }, `${i + 1}. ${d.title}`), " ", h("span", { class: "tag" }, TABS[d.k]?.label || ""), x.peek?.[i] ? h("p", { class: "small" }, x.peek[i] + "…") : null))) : null,
    x.hits?.length ? h("div", {}, h("h4", {}, "Verses that match"), h("ul", {}, x.hits.map(([r, t]) => h("li", {}, refLink(r), " ", h("span", { class: "small" }, t))))) : null];
}
function drawTurn(x) {
  if (!x.el) return;
  if (x.live) fill(x.el, x.a ? h("div", { class: "ai-answer" }, mdLite(x.a, x.docs)) : h("p", { class: "muted" }, "Searching the library…"));
  else if (x.err === "library") fill(x.el, h("p", {}, "Here is what the library has on this."), libView(x));
  else if (x.err) fill(x.el, h("p", { class: "error" }, x.err.startsWith("limit:") ? x.err.slice(6) : x.err === "stopped" ? "This answer was interrupted." : "QuranFacts couldn't answer just now."),
    h("div", { class: "row" }, h("button", { class: "btn small", onclick: () => { if (busy) return; turns = turns.filter((y) => y !== x); x.box?.remove(); ask(x.q); } }, "Try again")),
    x.docs?.length || x.hits?.length ? [h("p", { class: "small" }, "Here is what the library has:"), libView(x)] : null);
  else fill(x.el, answerBody(x), answerTools(x));
}
function addTurn(x) {
  x.el = h("div", { class: "msg bot" });
  const box = h("div", { class: "turn" }, h("div", { class: "msg me", "data-noi18n": true, dir: "auto" }, x.q), x.el);
  Object.defineProperty(x, "box", { value: box, enumerable: false, configurable: true, writable: true });
  ui.log.append(box);
  drawTurn(x);
}
function setBusy(b) { busy = b; if (ui) { ui.input.disabled = ui.btn.disabled = b; ui.fresh.hidden = b || !turns.length; } }

async function ask(question) {
  if (busy) return;
  const x = { key: String(Date.now()), q: question, a: "", live: true };
  const earlier = turns.filter((y) => y.a && !y.err).slice(-4);
  turns.push(x); addTurn(x); setBusy(true); keepSession();
  x.box.scrollIntoView({ block: "start" });
  try {
    const words = question.toLowerCase().replace(/[^\p{L}\p{M}\p{N}'\s-]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
    const refs = refsIn(question);
    const docs = (await buildIndex()).map((d) => [score(d, words, refs), d]).filter(([s]) => s > 1).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, d]) => d);
    const qh = await quranHits(words);
    x.docs = docs.map(slim); x.peek = docs.map((d) => d.text.slice(0, 240)); x.hits = qh.map(([, s, v, t]) => [`${s}:${v}`, t]);
    const proxy = CONFIG.aiProxyUrl || "";
    if (!proxy) { x.err = "library"; return; }
    const verses = await verseContext(refs.length ? refs : qh.slice(0, 3).map(([, s, v]) => ({ s, v })));
    x.ctx = `LIBRARY ENTRIES:\n${docs.map((d, i) => `[${i + 1}] ${d.kind}: ${d.title}\n${d.text.slice(0, 1400)}${d.hadith.length ? "\nHadith cited: " + d.hadith.map(hadithLabel).join(", ") : ""}`).join("\n\n") || "(none matched)"}\n\nVERSE TEXTS:\n${verses || "(none)"}`;
    const say = (y) => ({ role: "user", content: `${y.ctx || ""}\n\nQUESTION: ${y.q}` });
    const messages = [...earlier.flatMap((y) => [say(y), { role: "assistant", content: y.a }]), say(x)];
    const res = await fetch(proxy, { method: "POST", headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" }, body: JSON.stringify({ max_tokens: 6000, stream: true, system: SYSTEM, messages }) });
    if (!res.ok) { const e = await res.text(); throw new Error(`${res.status}: ${e.slice(0, 300)}`); }
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "", last = 0, ended = false;
    const line = (l) => {
      if (!l.startsWith("data:")) return;
      let ev; try { ev = JSON.parse(l.slice(5)); } catch { return; }
      if (ev.type === "content_block_delta" && ev.delta?.text) x.a += ev.delta.text;
      if (ev.type === "message_delta" && ev.delta?.stop_reason === "max_tokens") x.cut = true;
      if (ev.type === "message_stop") ended = true;
    };
    try {
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i).trim()); buf = buf.slice(i + 1); }
        if (Date.now() - last > 120) { drawTurn(x); last = Date.now(); }
      }
      line(buf.trim());
    } catch (e) { if (!x.a.trim()) throw e; }     // connection dropped part-way: keep what arrived
    if (!x.a.trim()) throw new Error("empty answer");
    if (!ended) x.cut = true;
  } catch (e) {
    console.warn("QuranFacts:", e);
    x.err = /^429:/.test(e.message) ? "limit:" + e.message.slice(4).trim() : "failed";
  } finally {
    x.live = false; drawTurn(x); setBusy(false); keepSession();
    if (ui?.input.isConnected && matchMedia("(hover: hover)").matches) ui.input.focus({ preventScroll: true });
  }
}

export function viewAsk(_p, q) {
  const input = h("textarea", { rows: 2, "aria-label": "Ask a question", placeholder: "Ask anything about the Quran or hadith — or propose a verse you think foretold something" });
  const btn = h("button", { class: "btn primary" }, "Ask");
  const fresh = h("button", { class: "btn small", onclick: () => { if (busy) return; turns = []; keepSession(); ui.log.replaceChildren(); fresh.hidden = true; window.scrollTo(0, 0); input.focus(); } }, "Start a new conversation");
  ui = { log: h("div", { class: "chat-log" }), input, btn, fresh };
  const go = () => { const t = input.value.trim(); if (!t || busy) return; input.value = ""; ask(t); };
  btn.addEventListener("click", go);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  const examples = ["Did 30:2-4 predict the Roman victory over Persia?", "Who collected the Quran and when?", "What does 4:34 mean, and how do translations differ?", "Is the story of the Sleepers of the Cave found in Christian sources?", "How reliable is Sahih al-Bukhari?"];
  fill(main(), h("h1", {}, "Ask a question"),
    h("p", { class: "lead" }, "QuranFacts answers from the Quran, the hadith and this app's research, giving the traditional Muslim view and the view of academic historians, with links to every source it uses. You can also propose a verse you think foretold something: it will give you the Arabic, a translation and the history behind it."),
    h("div", { class: "chips" }, examples.map((e) => h("button", { class: "chip", onclick: () => { if (!busy) ask(e); } }, e))),
    ui.log, h("div", { class: "chat-input" }, input, btn), h("div", { class: "row ask-foot" }, fresh, h("a", { href: "#/saved" }, "Saved answers")),
    h("p", { class: "tiny muted" }, CONFIG.aiProxyUrl ? "Answers are written by an AI model (Claude, or a backup model if Claude is unavailable) and can contain mistakes; check the linked sources. This site does not store your questions unless you send a report. Your conversation stays in this browser tab until you close it; answers you save stay on this device." : "The AI assistant isn't configured for this site yet, so Ask shows matching research and verses."));
  turns.forEach(addTurn);
  setBusy(busy);
  // A question from the search box arrives in the address. Coming back to that address shows the
  // answer already given instead of asking (and answering differently) a second time.
  const pre = q?.get("q")?.trim();
  const had = pre && turns.findLast((x) => x.q === pre);
  if (pre && !had) { if (busy) input.value = pre; else ask(pre); }
  else if (turns.length) (had || turns[turns.length - 1]).box.scrollIntoView({ block: "start" });
}
export { manifest, getJSON, D, fmtRef };
