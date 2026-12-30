// Offline support: the app shell is cached on install; Quran and hadith data
// are cached as you open them.
const VERSION = "v7";
const SHELL = `shell-${VERSION}`;
const DATA = `data-${VERSION}`;
const SHELL_FILES = ["./", "index.html", "app.js", "util.js", "quran.js", "hadith.js", "research.js", "ask.js", "store.js", "i18n.js", "config.js", "style.css", "icon.svg", "manifest.webmanifest", "fonts/amiri-quran-arabic-400-normal.woff2", "fonts/amiri-arabic-400-normal.woff2",
  "../variants.json", "../manuscripts.json", "../parallels.json", "../abrogation.json", "../contradictions.json", "../prophecies.json", "../hard-passages.json", "../firsts.json",
  "../translation-bias.json", "../composition.json", "../hadith-studies.json", "../early-sources.json", "../claims.json", "../history.json", "../surah-intros.json", "../books.json", "../keywords.json", "../people.json", "../surah-context.json", "../set-told.json", "../quran-bible.json", "../translations-guide.json", "../must-read.json"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const ext = /cdn\.jsdelivr\.net/.test(url.host);
  if (url.origin !== location.origin && !ext) return;
  const isData = url.pathname.includes("/data/") || ext;
  if (isData && !url.pathname.endsWith("manifest.json")) {
    e.respondWith(caches.open(DATA).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
  } else {
    e.respondWith(fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  }
});
