// "Ask a question": searches the app's research, the Quran and hadith first, then
// (through the site's AI proxy) writes an answer that cites what it found.
import { h, fill, main, getJSON, D, settings, CONFIG, parseRange, fmtRef, refLink, hadithLabel } from "./util.js";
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
    for (const it of d?.items || []) INDEX.push({ kind: TABS[k].label, title: it.title, text: [it.summary, ...(it.details || []), ...(it.readings || []), ...(it.explanations || []), ...(it.views || []).map((v) => `${v.who}: ${v.text}`), it.before, (it.sources || []).map((s) => `${s.a}, ${s.t} (${s.y})`).join("; ")].filter(Boolean).join(" "), refs: it.refs || [], hadith: it.hadith || [], open: () => entryPanel(k, it.id) });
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

function mdLite(text, docs) {
  const out = [];
  for (const block of text.split(/\n{2,}/)) {
    const m = block.match(/^(#{1,4})\s+(.*)/);
    if (m) { out.push(h(`h${Math.min(4, m[1].length + 2)}`, {}, inline(m[2], docs))); continue; }
    if (/^\s*[-*] /m.test(block)) { out.push(h("ul", {}, block.split(/\n/).filter((l) => l.trim()).map((l) => h("li", {}, inline(l.replace(/^\s*[-*]\s+/, ""), docs))))); continue; }
    out.push(h("p", {}, inline(block, docs)));
  }
  return out;
}
function inline(t, docs) {
  return t.split(/(\*\*[^*]+\*\*|\[\d+\]|\b\d{1,3}:\d{1,3}\b|\b(?:Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasa'i|Ibn Majah)\s+\d+)/g).map((p) => {
    if (/^\*\*/.test(p)) return h("b", {}, p.slice(2, -2));
    const c = p.match(/^\[(\d+)\]$/); if (c && docs[+c[1] - 1]) return h("button", { class: "cite", onclick: docs[+c[1] - 1].open }, c[1]);
    const r = p.match(/^(\d{1,3}):(\d{1,3})$/); if (r && +r[1] <= 114) return refLink(p, p);
    const hd = p.match(/^(Bukhari|Muslim|Abu Dawud|Tirmidhi|Nasa'i|Ibn Majah)\s+(\d+)$/);
    if (hd) { const c2 = { Bukhari: "bukhari", Muslim: "muslim", "Abu Dawud": "abudawud", Tirmidhi: "tirmidhi", "Nasa'i": "nasai", "Ibn Majah": "ibnmajah" }[hd[1]]; return h("button", { class: "linkish", onclick: () => hadithPanel(`${c2}:${hd[2]}`) }, p); }
    return p;
  });
}
const history = [];
async function ask(question, log, input, btn) {
  const words = question.toLowerCase().replace(/[^a-z0-9'\s-]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
  const refs = refsIn(question);
  const idx = await buildIndex();
  const docs = idx.map((d) => [score(d, words, refs), d]).filter(([s]) => s > 1).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, d]) => d);
  const qh = await quranHits(words);
  const me = h("div", { class: "msg me" }, question);
  const bot = h("div", { class: "msg bot" }, h("p", { class: "muted" }, "Searching the library…"));
  log.append(me, bot); bot.scrollIntoView({ block: "end" });
  const libView = () => [
    docs.length ? h("div", {}, h("h4", {}, "From this app's research"), docs.map((d, i) => h("div", { class: "ai-hit" }, h("button", { class: "linkish", onclick: d.open }, `${i + 1}. ${d.title}`), " ", h("span", { class: "tag" }, d.kind), h("p", { class: "small" }, d.text.slice(0, 240) + "…")))) : null,
    qh.length ? h("div", {}, h("h4", {}, "Verses that match"), h("ul", {}, qh.map(([, s, v, t]) => h("li", {}, refLink(`${s}:${v}`), " ", h("span", { class: "small" }, t))))) : null];
  const proxy = CONFIG.aiProxyUrl || "";
  if (!proxy) { fill(bot, h("p", {}, "Here is what the library has on this."), libView()); return; }
  input.disabled = btn.disabled = true;
  const verses = await verseContext(refs.length ? refs : qh.slice(0, 3).map(([, s, v]) => ({ s, v })));
  const context = `LIBRARY ENTRIES:\n${docs.map((d, i) => `[${i + 1}] ${d.kind}: ${d.title}\n${d.text.slice(0, 1400)}${d.hadith.length ? "\nHadith cited: " + d.hadith.map(hadithLabel).join(", ") : ""}`).join("\n\n") || "(none matched)"}\n\nVERSE TEXTS:\n${verses || "(none)"}`;
  const messages = [...history.slice(-8), { role: "user", content: `${context}\n\nQUESTION: ${question}` }];
  let out = "";
  const draw = () => fill(bot, mdLite(out || "…", docs), docs.length ? h("div", { class: "ai-sources small" }, h("b", {}, "Library entries used: "), docs.map((d, i) => h("div", {}, `[${i + 1}] `, h("button", { class: "linkish", onclick: d.open }, d.title)))) : null);
  draw();
  try {
    const res = await fetch(proxy, { method: "POST", headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" }, body: JSON.stringify({ max_tokens: 6000, stream: true, system: SYSTEM, messages }) });
    if (!res.ok) { const e = await res.text(); throw new Error(`${res.status}: ${e.slice(0, 300)}`); }
    const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = "", last = 0;
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        try { const ev = JSON.parse(line.slice(5)); if (ev.type === "content_block_delta" && ev.delta?.text) out += ev.delta.text; } catch { /* partial line */ }
      }
      if (Date.now() - last > 120) { draw(); last = Date.now(); }
    }
    draw();
    history.push({ role: "user", content: `${context}\n\nQUESTION: ${question}` }, { role: "assistant", content: out });
  } catch (e) {
    fill(bot, h("p", { class: "error" }, /^429:/.test(e.message) ? e.message.slice(5).trim() : "QuranFacts couldn't answer just now."), h("p", { class: "small" }, "Here is what the library has:"), libView());
  } finally { input.disabled = btn.disabled = false; input.focus(); }
}

export function viewAsk(_p, q) {
  const log = h("div", { class: "chat-log" });
  const input = h("textarea", { rows: 2, placeholder: "Ask anything about the Quran or hadith — or propose a verse you think foretold something" });
  const btn = h("button", { class: "btn primary" }, "Ask");
  const go = () => { const t = input.value.trim(); if (!t) return; input.value = ""; ask(t, log, input, btn); };
  btn.addEventListener("click", go);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(); } });
  const examples = ["Did 30:2-4 predict the Roman victory over Persia?", "Who collected the Quran and when?", "What does 4:34 mean, and how do translations differ?", "Is the story of the Sleepers of the Cave found in Christian sources?", "How reliable is Sahih al-Bukhari?"];
  fill(main(), h("h1", {}, "Ask a question"),
    h("p", { class: "lead" }, "QuranFacts answers from the Quran, the hadith and this app's research, giving the traditional Muslim view and the view of academic historians, with links to every source it uses. You can also propose a verse you think foretold something: it will give you the Arabic, a translation and the history behind it."),
    h("div", { class: "chips" }, examples.map((e) => h("button", { class: "chip", onclick: () => { input.value = e; go(); } }, e))),
    log, h("div", { class: "chat-input" }, input, btn),
    h("p", { class: "tiny muted" }, CONFIG.aiProxyUrl ? "Answers are written by an AI model (Claude, or a backup model if Claude is unavailable) and can contain mistakes; check the linked sources. This site does not store your questions." : "The AI assistant isn't configured for this site yet, so Ask shows matching research and verses."));
  const pre = q?.get("q"); if (pre) { input.value = pre; go(); }
}
export { manifest, getJSON, D, fmtRef };
