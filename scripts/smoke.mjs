// Pre-deploy checks. Run by the build before anything is published; a failure
// stops the deploy, so the live site stays on the last good version.
//   1. every data file parses; entries have unique ids; verse references are real
//   2. the main pages open in a real browser with no script errors and real content
// Usage: node scripts/smoke.mjs site
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, extname } from "node:path";
import { createServer } from "node:http";

const root = process.argv[2] || "site";
const problems = [];
const fail = (m) => { problems.push(m); console.log("  FAIL " + m); };

// ---------- 1. data files
console.log("Checking data files…");
const data = {};
for (const f of readdirSync(root).filter((f) => f.endsWith(".json"))) {
  try { data[f] = JSON.parse(readFileSync(join(root, f), "utf8")); }
  catch (e) { fail(`${f} is not valid JSON: ${e.message}`); }
}
if (!existsSync(join(root, "data/manifest.json"))) fail("data/manifest.json is missing (Quran data was not built)");
let surahs = null;
try { surahs = JSON.parse(readFileSync(join(root, "data/surahs.json"), "utf8")); } catch { fail("data/surahs.json is missing or invalid"); }
const verses = (s) => (surahs?.surahs || surahs || []).find?.((x) => x.n === s)?.verses;
const refOk = (r) => {
  // accepts S, S:V, S:V-W, S:V-S2:W
  const m = /^(\d+)(?::(\d+))?(?:-(?:(\d+):)?(\d+))?$/.exec(String(r));
  if (!m) return false;
  const s = +m[1], v = m[2] ? +m[2] : 1, s2 = m[3] ? +m[3] : s, w = m[4] ? +m[4] : v;
  if (s < 1 || s > 114 || s2 < s || s2 > 114) return false;
  if (!surahs) return true;
  const n = verses(s), n2 = verses(s2);
  return v >= 1 && v <= n && w >= 1 && w <= n2 && (s2 > s || w >= v);
};
for (const [f, d] of Object.entries(data)) {
  if (!Array.isArray(d?.items)) continue;
  const seen = new Set();
  for (const x of d.items) {
    if (!x.id) { fail(`${f}: an entry has no id`); continue; }
    if (seen.has(x.id)) fail(`${f}: duplicate id "${x.id}"`);
    seen.add(x.id);
    if (x.img && !x.img.file) fail(`${f} "${x.id}": picture has no file name`);
    for (const r of [...(x.refs || []), ...(x.a?.refs || []), ...(x.b?.refs || []), ...(x.from || []), ...(x.to || [])])
      if (typeof r === "string" && /^\d/.test(r) && !refOk(r)) fail(`${f} "${x.id}": verse reference "${r}" does not exist`);
  }
}
console.log(`  ${Object.keys(data).length} data files read`);

// damaged verses in the source copies must never reach the reader as text ("missing", "S", "see v")
{
  const M = JSON.parse(readFileSync(join(root, "data/manifest.json"), "utf8"));
  const split = JSON.parse(readFileSync(join(root, "data/quran/uthmani.json"), "utf8")).flat().filter((x) => /[\u064B\u08F0\u08F1] [\u0627\u0649]\u0652?[\u06D6-\u06ED]*( |$)/.test(x)).length;
  if (split) fail(`Arabic text: ${split} verses have a final letter split from its word`);
  for (const t of M.translations.filter((t) => t.lang === "en")) JSON.parse(readFileSync(join(root, `data/quran/${t.id}.json`), "utf8")).forEach((ch, s) => ch.forEach((x, v) => {
    if (/^\W*(missing|not identifiable|empty verse|see v)\b/i.test(x) || /^[A-Z](\. [A-Z])?$/.test(x) && t.id !== "eng_literal" || !x && !t.gaps?.[`${s + 1}:${v + 1}`]) fail(`${t.short} ${s + 1}:${v + 1}: damaged text "${x}"`);
  }));
}

// ---------- 2. pages in a browser
const routes = ["/", "/tour.html", "/privacy.html", "/surah/", "/surah/18-al-kahf/", "/passage/", "/passage/ayatul-kursi/", "/passage/four-quls/", "/e/",
  "/app/#/read/1", "/app/#/read/2/255", "/app/#/read/4/34", "/app/#/surahs", "/app/#/hadith", "/app/#/hadith/bukhari/1",
  "/app/#/study", "/app/#/t/variants", "/app/#/t/manuscripts", "/app/#/t/hard", "/app/#/t/firsts", "/app/#/t/prophecies", "/app/#/t/quranbible",
  "/app/#/compare/4/34", "/app/#/translations", "/app/#/topic?q=mercy", "/app/#/history", "/app/#/settold", "/app/#/scholars", "/app/#/mustread", "/app/#/ask", "/app/#/settings",
  "/app/?lang=es#/study"];
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".vtt": "text/vtt", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const file = join(root, p);
  if (!file.startsWith(join(root)) || !existsSync(file)) { res.writeHead(404); return res.end("not found"); }
  if (extname(file) === ".mp4") { res.writeHead(204); return res.end(); }
  res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(8799, r));
const { chromium } = await import("playwright");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ["--no-sandbox"] } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
await ctx.addInitScript(() => { try { for (const k of ["quran-sources:welcomed", "quran-sources:welcome"]) localStorage.setItem(k, "1"); } catch {} });
await ctx.route("**/functions/v1/**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
for (const route of routes) {
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto("http://localhost:8799" + route, { waitUntil: "load", timeout: 30000 });
    // wait for real content (slow pages such as Compare load many files), then let late scripts settle
    await page.waitForFunction(() => ((document.querySelector("main") || document.body).innerText || "").trim().length >= 80, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(route.startsWith("/app/") ? 800 : 200);
    const text = await page.evaluate(() => (document.querySelector("main") || document.body).innerText.trim());
    if (errors.length) fail(`${route}: script error — ${errors[0].slice(0, 200)}`);
    else if (text.length < 80) fail(`${route}: page is (nearly) empty`);
    else console.log(`  ok   ${route}`);
  } catch (e) { fail(`${route}: did not load — ${e.message.slice(0, 160)}`); }
  await page.close();
}
// ---------- 3. Ask a question, with a stand-in for the AI: no words lost, links work, the answer survives leaving the page
{
  const answer = "## Traditional view\nHEADTEXT follows its heading [1].\n\nLISTINTRO:\n1. first 2:255\n2. second\n\n| A | B |\n|---|---|\n| CELL | x |\n\n> QUOTED line\nLASTLINE.";
  const sse = answer.match(/[\s\S]{1,7}/g).map((text) => `data: ${JSON.stringify({ type: "content_block_delta", delta: { type: "text_delta", text } })}\n\n`).join("") + 'data: {"type":"message_stop"}\n\n';
  let asked = 0;
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/functions/v1/ask-quran", (r) => { asked++; return r.fulfill({ status: 200, contentType: "text/event-stream", body: sse }); });
  try {
    await page.goto("http://localhost:8799/app/#/ask?q=" + encodeURIComponent("What does 2:255 say about the throne?"));
    await page.waitForSelector(".ai-tools", { timeout: 30000 });
    const text = await page.innerText(".ai-answer");
    for (const w of ["HEADTEXT", "LISTINTRO", "first", "second", "CELL", "QUOTED", "LASTLINE"]) if (!text.includes(w)) fail(`Ask: the answer lost the words "${w}"`);
    if (await page.locator(".ai-answer ol > li").count() !== 2) fail("Ask: numbered list not drawn");
    await page.click(".ai-answer a.ref");
    await page.waitForSelector(".verse", { timeout: 15000 });
    await page.goBack();
    await page.waitForSelector(".ai-tools", { timeout: 15000 });
    if (asked !== 1) fail(`Ask: coming back to an answer asked the AI again (${asked} times)`);
    await page.click(".ai-tools button:has-text('Save')");
    await page.goto("http://localhost:8799/app/#/saved");
    await page.waitForSelector(".saved-ans", { timeout: 10000 });
    if (errors.length) fail("Ask: script error — " + errors[0].slice(0, 200));
    else console.log("  ok   Ask a question: answer, return, save");
  } catch (e) { fail("Ask: " + e.message.slice(0, 200)); }
  await page.close();
}
await browser.close();
server.close();
if (problems.length) {
  console.log(`\n${problems.length} problem(s) found — not deploying. The live site stays on the last good version.`);
  process.exit(1);
}
console.log("\nAll checks passed.");
