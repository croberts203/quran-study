// Reading tools for the plain surah and passage pages: recitation, transliteration on/off, English on/off, go to verse.
// The pages work without it. Choices are kept on this device only.
(() => {
  const rows = [...document.querySelectorAll(".v[data-s]")];
  if (!rows.length) return;
  const get = (k) => { try { return localStorage.getItem("qs-page:" + k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem("qs-page:" + k, v); } catch { /* private mode */ } };
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const RECITERS = [["Alafasy_128kbps", "Mishary Alafasy"], ["Abdul_Basit_Murattal_192kbps", "Abdul Basit"], ["Husary_128kbps", "al-Husary (slow, clear)"], ["Minshawy_Murattal_128kbps", "al-Minshawi"], ["Ghamadi_40kbps", "Saad al-Ghamdi"]];
  const root = document.documentElement, audio = new Audio();
  let at = -1, single = false;

  const play = el("button", { type: "button", className: "go", textContent: "▶ Listen" });
  const reciter = el("select", { ariaLabel: "Reciter" }, ...RECITERS.map(([v, t]) => el("option", { value: v, textContent: t })));
  if (RECITERS.some(([v]) => v === get("reciter"))) reciter.value = get("reciter");
  const err = el("p", { className: "err", hidden: true, role: "status" });
  const tick = (label, key, cls) => {
    const box = el("input", { type: "checkbox", checked: get(key) !== "0" });
    const set = () => root.classList.toggle(cls, !box.checked);
    box.addEventListener("change", () => { put(key, box.checked ? "1" : "0"); set(); });
    set();
    return el("label", {}, box, label);
  };
  const bar = el("div", { className: "bar" }, play, reciter);
  if (document.querySelector(".tl")) bar.append(tick("Transliteration", "tl", "no-tl"));
  bar.append(tick("English", "en", "no-en"));
  if (rows.length > 20) {
    const n = el("input", { type: "number", min: 1, max: rows.length, placeholder: "Verse", ariaLabel: "Go to verse" });
    n.addEventListener("change", () => { const r = rows[n.value - 1]; if (r) setTimeout(() => { r.querySelector(".pl")?.focus({ preventScroll: true }); r.scrollIntoView({ block: "start" }); }); });
    bar.append(n);
  }
  bar.append(err);

  const show = () => { play.textContent = at < 0 ? "▶ Listen" : audio.paused ? "▶ Continue" : "❚❚ Pause"; };
  const stop = () => { audio.pause(); rows[at]?.classList.remove("on"); at = -1; show(); };
  const start = (i) => {
    rows[at]?.classList.remove("on");
    at = i; err.hidden = true;
    const r = rows[i], pad = (x) => String(x).padStart(3, "0");
    r.classList.add("on");
    const b = r.getBoundingClientRect();
    if (b.top < bar.offsetHeight || b.bottom > innerHeight) r.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    audio.src = `https://everyayah.com/data/${reciter.value}/${pad(r.dataset.s)}${pad(r.dataset.v)}.mp3`;
    audio.play().catch(() => {});
  };
  const resume = () => audio.play().catch(() => {});
  play.addEventListener("click", () => { if (at < 0) { single = false; start(0); } else if (audio.paused) resume(); else audio.pause(); });
  reciter.addEventListener("change", () => { put("reciter", reciter.value); if (at >= 0) start(at); });
  audio.addEventListener("play", show);
  audio.addEventListener("pause", show);
  audio.addEventListener("ended", () => { if (single || at + 1 >= rows.length) stop(); else start(at + 1); });
  audio.addEventListener("error", () => { if (at < 0) return; stop(); err.textContent = "The recitation could not be loaded. Check your internet connection or try another reciter."; err.hidden = false; });
  rows.forEach((r, i) => {
    const b = el("button", { type: "button", className: "pl", textContent: "▶ Verse", ariaLabel: `Listen to ${r.dataset.s}:${r.dataset.v}` });
    b.addEventListener("click", () => { single = true; start(i); });
    r.append(b);
  });
  // the bar sits just above the first verse and stays in view while the reader scrolls
  const first = rows[0].previousElementSibling?.matches(".v, h3") ? rows[0].previousElementSibling : rows[0];
  first.before(bar);
  root.classList.add("has-bar");
  if (location.hash.startsWith("#v")) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" });
})();
