# Quran Sources (quransources.com)

A Quran and hadith study web app and landing page, sister site of [biblestruth.com](https://biblestruth.com):

- **`site/index.html`**: the public webpage
- **`site/app/`**: the app (installable on Android and iPhone from the browser; works offline for what you've opened)

## What the app does

- **Read:** the Arabic (Uthmani script, simple spelling, or the bare consonantal skeleton without dots as in the earliest manuscripts) beside up to four of 36 bundled translations in 20 languages, plus ~450 more from an online library. Word by word with roots and grammar. Swipe to change surah.
- **Tap a word:** transliteration, meaning, root, dictionary form, grammar, and every verse with that root.
- **Tap a verse number:** classical commentary (Ibn Kathir, al-Jalalayn, al-Wahidi's occasions of revelation, Ma'arif al-Qur'an, al-Tabari, al-Qurtubi, a variant-readings encyclopedia…), hadith that quote the verse, the oldest manuscript covering it, Corpus Coranicum link, notes, highlights, bookmarks, recitation.
- **Listen:** five reciters, verse lit up as it plays.
- **Hadith:** Bukhari, Muslim, Abu Dawud, Tirmidhi, Nasa'i, Ibn Majah, Malik, Nawawi 40, Qudsi 40 — Arabic and English, scholars' grades, search.
- **Research (Study tab):** variant readings and lost verses; the oldest copies; how the Quran came together; outside sources; earlier Jewish and Christian writings (linked to biblestruth.com); abrogation; apparent contradictions; prophecies in context; history and science claims; how reliable hadith are; translation choices; Difficult Passages; Good Ideas the Quran Put Forward. Every entry gives the traditional Muslim view and the academic view with sources. Entries live in `site/*.json`.
- **Must read:** seventeen books to start with (`site/must-read.json`), each chosen from works the research already cites; the "cited in" counts are worked out live.
- **Compare:** every translation of a verse, with translator additions highlighted.
- **Ask a question (QuranFacts):** answers from the app's research, the Quran and hadith. AI answers through `supabase/functions/ask-quran` when `aiProxyUrl` is set in `site/app/config.js`. The conversation stays in the browser tab while the reader opens verses and comes back; ☆ Save keeps an answer on the device (Saved page, included in backups); ⚑ Report this answer sends it to the `corrections` table through the same form as Suggest a correction.
- **Plans, Saved, backup**, and optional cloud sync (`supabase/schema.sql`).

## Setup

1. Push to GitHub. In the repo: **Settings → Pages → Source: GitHub Actions**.
2. The **Build data and deploy** workflow downloads the Quran, translations, morphology, word-by-word English and hadith, converts them into `site/data/`, and publishes the site.
3. `site/CNAME` holds the custom domain. DNS: four A records for `@` (185.199.108.153, .109.153, .110.153, .111.153) and a CNAME `www` → `croberts203.github.io`.

Local test: `python scripts/build_data.py --out site/data` then `cd site && python -m http.server 8000` and open http://localhost:8000/app/.

## Data sources and licences

| Data | Source | Licence |
|---|---|---|
| Quran text, translations | Tanzil.net, King Fahd Complex, QuranEnc via fawazahmed0/quran-api | Free distribution with attribution (per distributor); Sale, Rodwell, Palmer public domain |
| Morphology, roots, lemmas | Quranic Arabic Corpus (via mustafa0x/quran-morphology) | GNU GPL |
| Word-by-word English | quran.com API (at build time) | As given by quran.com |
| Hadith and grades | fawazahmed0/hadith-api | As given by the collection |
| Commentaries | spa5k/tafsir_api (from quran.com), loaded on demand | As given by the source |
| Recitations | everyayah.com | As given by the source |
| Fonts | Amiri / Amiri Quran (Khaled Hosny) | SIL Open Font License |
| Research entries | Written for this app (`site/*.json`) | Yours |

## Search pages

`scripts/build_pages.mjs` runs on every deploy, after the data build. It writes a page for each surah (`site/surah/`), a page for each research entry (`site/e/`), a page for each short passage people look up, such as Ayatul Kursi (`site/passage/`, written in `site/passages.json`), and `site/sitemap.xml`. They are git-ignored: change the JSON files or the script, never the pages. `site/reader.js` adds the recitation, transliteration and go-to-verse bar to them. In `passages.json`, the last item of each hadith is a quotation: the build stops if it is not word for word in the collection.

## Damaged verses in the older translations

The free copies of Sale, Rodwell and Palmer have gaps ("missing", "see v", or opening letters cut to one letter). `repair()` in `scripts/build_data.py` empties them and lists them under `gaps` in `manifest.json`; the app then says the text is missing in our copy (`gapNote` in `site/app/quran.js`).
