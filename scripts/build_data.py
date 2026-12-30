#!/usr/bin/env python3
"""Download and convert the Quran and hadith data for Quran Sources.

Run by the GitHub Actions deploy workflow (or locally):
    python scripts/build_data.py --out site/data

Every source is optional: if one fails, the site still builds without that
feature and the problem is listed in site/data/manifest.json ("errors") and on
the app's About page.
"""
import argparse, collections, html, json, math, os, re, sys, time, urllib.request, urllib.error
from collections import defaultdict
from pathlib import Path

RAW = "https://raw.githubusercontent.com"
QAPI = f"{RAW}/fawazahmed0/quran-api/1"
HAPI = f"{RAW}/fawazahmed0/hadith-api/1"
MORPH = f"{RAW}/mustafa0x/quran-morphology/master/quran-morphology.txt"
WBW = "https://api.quran.com/api/v4/verses/by_chapter/{s}?words=true&word_fields=text_uthmani&per_page=300&language=en&word_translation_language=en"
TANZIL_META = "https://tanzil.net/res/text/metadata/quran-data.js"

# Arabic texts. (Warsh and the other readings number verses differently, so they
# are described in the Variant readings tab rather than shown as columns.)
ARABIC = [
    ("ara-quranuthmanihaf", "Uthmani script (Hafs, Madina Mushaf)", "uthmani"),
    ("ara-quransimple", "Simple script (modern spelling)", "simple"),
]
TRANSLIT = ("ara-quran-la", "Transliteration (Tanzil)")

# Bundled translations. Only texts that Tanzil / QuranEnc / the King Fahd Complex
# distribute for free use, plus out-of-copyright translations (Sale 1734,
# Rodwell 1861, Palmer 1880). Commercial translations (Abdel Haleem, The Study
# Quran, Dawood...) are not bundled.
# (edition, short, name, lang, approach, translator background)
TRANSLATIONS = [
    ("eng-ummmuhammad", "Sahih", "Sahih International (1997)", "en", "literal", "Muslim (Saudi-published)"),
    ("eng-mohammedmarmadu", "Pickthall", "Marmaduke Pickthall (1930)", "en", "literal", "Muslim convert, British"),
    ("eng-abdullahyusufal", "Yusuf Ali", "Abdullah Yusuf Ali (1934)", "en", "interpretive", "Muslim, Indian"),
    ("eng-ajarberry", "Arberry", "A. J. Arberry (1955)", "en", "literary", "Non-Muslim scholar, Cambridge"),
    ("eng-muhammadtaqiudd", "Hilali-Khan", "Hilali & Khan, The Noble Quran (1977)", "en", "commentary-in-text", "Muslim (Saudi, Salafi)"),
    ("eng-mohammadhabibsh", "Shakir", "M. H. Shakir (1959)", "en", "literal", "Muslim (Shi'i edition)"),
    ("eng-aliquliqarai", "Qarai", "Ali Quli Qara'i (2004)", "en", "literal", "Muslim (Shi'i)"),
    ("eng-wahiduddinkhan", "W. Khan", "Wahiduddin Khan (2009)", "en", "dynamic", "Muslim, Indian"),
    ("eng-talalitani", "Itani", "Talal Itani, Clear Quran (2012)", "en", "dynamic", "Muslim"),
    ("eng-abdulmajiddarya", "Daryabadi", "Abdul Majid Daryabadi (1957)", "en", "literal", "Muslim, Indian"),
    ("eng-ahmedali", "Ahmed Ali", "Ahmed Ali (1984)", "en", "literary", "Muslim, Pakistani"),
    ("eng-safiurrahmanalm", "Mubarakpuri", "Safi-ur-Rahman al-Mubarakpuri (Ibn Kathir abridgement)", "en", "commentary-in-text", "Muslim"),
    ("eng-literal", "Literal", "Literal word order (qurandatabase.org)", "en", "word-for-word", "—"),
    ("eng-georgesale", "Sale", "George Sale (1734)", "en", "commentary-in-text", "Non-Muslim, Anglican"),
    ("eng-johnmedowsrodwe", "Rodwell", "J. M. Rodwell (1861, chronological order)", "en", "literary", "Non-Muslim, Anglican clergyman"),
    ("eng-edwardhenrypalm", "Palmer", "E. H. Palmer (1880)", "en", "literary", "Non-Muslim scholar, Cambridge"),
    ("ara-jalaladdinalmah", "Jalalayn", "Tafsir al-Jalalayn (Arabic paraphrase)", "ar", "commentary", "Muslim, 15th century"),
    ("urd-fatehmuhammadja", "Jalandhry", "Fateh Muhammad Jalandhry", "ur", "literal", ""),
    ("urd-abulaalamaududi", "Maududi (Urdu)", "Abul A'la Maududi", "ur", "dynamic", ""),
    ("ind-indonesianislam", "Indonesia", "Ministry of Religious Affairs", "id", "literal", ""),
    ("tur-diyanetisleri", "Diyanet", "Diyanet İşleri", "tr", "literal", ""),
    ("fra-muhammadhamidul", "Hamidullah", "Muhammad Hamidullah", "fr", "literal", ""),
    ("deu-asfbubenheimand", "Bubenheim", "Bubenheim & Elyas", "de", "literal", ""),
    ("spa-juliocortes", "Cortés", "Julio Cortés", "es", "literal", ""),
    ("por-samirelhayek", "El Hayek", "Samir El Hayek", "pt", "literal", ""),
    ("ita-hamzarobertopic", "Piccardo", "Hamza Roberto Piccardo", "it", "literal", ""),
    ("nld-fredleemhuis", "Leemhuis", "Fred Leemhuis", "nl", "literal", ""),
    ("rus-elmirkuliev", "Kuliev", "Elmir Kuliev", "ru", "literal", ""),
    ("fas-nasermakaremshi", "Makarem", "Naser Makarem Shirazi", "fa", "literal", ""),
    ("ben-muhiuddinkhan", "Muhiuddin Khan", "Muhiuddin Khan", "bn", "literal", ""),
    ("hin-suhelfarooqkhan", "Farooq Khan", "Suhel Farooq Khan & Saifur Rahman Nadwi", "hi", "literal", ""),
    ("msa-abdullahmuhamma", "Basmeih", "Abdullah Muhammad Basmeih", "ms", "literal", ""),
    ("zho-majian", "Ma Jian", "Ma Jian", "zh", "literal", ""),
    ("swa-alimuhsinalbarw", "Al-Barwani", "Ali Muhsin Al-Barwani", "sw", "literal", ""),
    ("sqi-sherifahmeti", "Ahmeti", "Sherif Ahmeti", "sq", "literal", ""),
    ("bos-besimkorkut", "Korkut", "Besim Korkut", "bs", "literal", ""),
]

HADITH = [
    ("bukhari", "Sahih al-Bukhari", "al-Bukhari (d. 870)"),
    ("muslim", "Sahih Muslim", "Muslim ibn al-Hajjaj (d. 875)"),
    ("abudawud", "Sunan Abu Dawud", "Abu Dawud (d. 889)"),
    ("tirmidhi", "Jami' at-Tirmidhi", "al-Tirmidhi (d. 892)"),
    ("nasai", "Sunan an-Nasa'i", "al-Nasa'i (d. 915)"),
    ("ibnmajah", "Sunan Ibn Majah", "Ibn Majah (d. 887)"),
    ("malik", "Muwatta Malik", "Malik ibn Anas (d. 795)"),
    ("nawawi", "40 Hadith Nawawi", "al-Nawawi (d. 1277)"),
    ("qudsi", "40 Hadith Qudsi", "compiled selection"),
]

# Egyptian (Cairo 1924) order of revelation; checked against Tanzil when available.
EGYPT_ORDER = [5, 87, 89, 92, 112, 55, 39, 88, 113, 51, 52, 53, 96, 72, 54, 70, 50, 69, 44, 45, 73, 103, 74, 102, 42, 47, 48, 49, 85, 84,
               57, 75, 90, 58, 43, 41, 56, 38, 59, 60, 61, 62, 63, 64, 65, 66, 95, 111, 106, 34, 67, 76, 23, 37, 97, 46, 94, 105, 101, 91,
               109, 110, 104, 108, 99, 107, 77, 2, 78, 79, 71, 40, 3, 4, 31, 98, 33, 80, 81, 24, 7, 82, 86, 83, 27, 36, 8, 68, 10, 35,
               26, 9, 11, 12, 28, 1, 25, 100, 93, 14, 30, 16, 13, 32, 19, 29, 17, 15, 18, 114, 6, 22, 20, 21]
# Theodor Nöldeke & Friedrich Schwally, Geschichte des Qorāns (1909–38): four periods.
NOLDEKE = {
    "Meccan I": [96, 74, 111, 106, 108, 104, 107, 102, 105, 92, 90, 94, 93, 97, 86, 91, 80, 68, 87, 95, 103, 85, 73, 101, 99, 82, 81, 53,
                 84, 100, 79, 77, 78, 88, 89, 75, 83, 69, 51, 52, 56, 70, 55, 112, 109, 113, 114, 1],
    "Meccan II": [54, 37, 71, 76, 44, 50, 20, 26, 15, 19, 38, 36, 43, 72, 67, 23, 21, 25, 17, 27, 18],
    "Meccan III": [32, 41, 45, 16, 30, 11, 14, 12, 40, 28, 39, 29, 31, 42, 10, 34, 35, 7, 46, 6, 13],
    "Medinan": [2, 98, 64, 62, 8, 47, 3, 61, 57, 4, 65, 59, 33, 63, 24, 58, 22, 48, 66, 60, 110, 49, 9, 5],
}

errors = []
CACHE = Path(".cache")


def fetch(url, tries=3, binary=False):
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", url)[-180:]
    p = CACHE / name
    if p.exists() and p.stat().st_size > 0:
        b = p.read_bytes()
        return b if binary else b.decode("utf-8")
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "quran-sources-build/1.0", "Accept": "application/json, text/plain, */*"})
            with urllib.request.urlopen(req, timeout=90) as r:
                b = r.read()
            CACHE.mkdir(exist_ok=True)
            p.write_bytes(b)
            return b if binary else b.decode("utf-8")
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"{url}: {last}")


def dump(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def quran_edition(ed):
    d = json.loads(fetch(f"{QAPI}/editions/{ed}.min.json"))
    out = [[] for _ in range(114)]
    for v in d["quran"]:
        ch = out[v["chapter"] - 1]
        while len(ch) < v["verse"] - 1:
            ch.append("")
        ch.append(html.unescape(v["text"]).strip())
    return out


# Surahs whose first verse opens with separate letters (alif lam mim ...); 42 has a second set in verse 2.
LETTER_VERSES = [(s, 1) for s in (2, 3, 7, 10, 11, 12, 13, 14, 15, 19, 20, 26, 27, 28, 29, 30, 31, 32, 36, 38, 40, 41, 42, 43, 44, 45, 46, 50, 68)] + [(42, 2)]
BARE = lambda t: re.sub(r"[\u064B-\u065F\u0670]", "", t).replace("ٱ", "ا")
PLACEHOLDER = re.compile(r"^\W*(missing|not identifiable|empty verse\W+see|see v)\W*$", re.I)


def repair(ed, q):
    """Known damage in the source files. Returns {"s:v": kind} for verses the reader should be told about:
    "missing" = no text in this copy (the verse is left empty); "letters" = the opening letters were lost;
    "part" = only part of the verse is there. Nothing is invented: only lost text that the copy itself proves is restored."""
    gaps = {}
    if ed == "ara-quranuthmanihaf":
        # The source puts a space between a final tanwin and its silent alif or ya, splitting the word (about 1,580 verses).
        # Checked against the word counts of the Quranic Arabic Corpus. Only the space is removed.
        for ch in q:
            ch[:] = [re.sub(r"([\u064B\u08F0\u08F1]) ([\u0627\u0649]\u0652?)(?=[\u06D6-\u06ED]*(?: |$))", r"\1\2", t) for t in ch]
        return gaps
    if ed == "ara-quransimple":  # the opening line was run into verse 1; the app shows it as a heading
        for ch in q[1:]:
            w = ch[0].split()
            if len(w) > 4 and BARE(" ".join(w[:4])) == "بسم الله الرحمن الرحيم":
                ch[0] = " ".join(w[4:])
        return gaps
    if ed == "eng-mohammedmarmadu":
        q[2][0] = re.sub(r"^Alim\. Lam", "Alif. Lam", q[2][0])  # typing slip; 2:1 has the same letters
    if ed == "eng-abdullahyusufal":  # "A.L.M." lost its "A." in the copy
        for s in range(114):
            q[s][0] = re.sub(r"^(L\. (?:M|R)\b)", r"A. \1", q[s][0])
    for s, ch in enumerate(q, 1):
        for v, t in enumerate(ch, 1):
            if not t or PLACEHOLDER.match(t):
                ch[v - 1], gaps[f"{s}:{v}"] = "", "missing"
            elif re.match(r"^missing\W+", t, re.I):
                ch[v - 1], gaps[f"{s}:{v}"] = re.sub(r"^missing\W+", "", t, flags=re.I), "part"
    if ed in ("eng-georgesale", "eng-edwardhenrypalm"):
        for s, v in LETTER_VERSES:
            t = q[s - 1][v - 1]
            if re.match(r"^(alif|elif)\b", t, re.I):
                continue
            gaps[f"{s}:{v}"] = "letters"
            q[s - 1][v - 1] = "" if len(t) <= 4 else re.sub(r"^[A-Z]\. ", "", t)
    return gaps


def build_surahs(out: Path, counts):
    info = json.loads(fetch(f"{QAPI}/info.json"))
    order = EGYPT_ORDER
    try:
        js = fetch(TANZIL_META)
        m = re.search(r"Sura\s*=\s*\[(.*?)\n\];", js, re.S)
        rows = re.findall(r"\[\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*'([^']*)',\s*\"([^\"]*)\",\s*'([^']*)',\s*'(\w+)'\s*\]", m.group(1)) if m else []
        if len(rows) >= 114:
            order = [int(r[2]) for r in rows[:114]]
    except Exception as e:  # noqa: BLE001
        print("  (Tanzil metadata not reachable; using built-in revelation order)", e)
    assert sorted(order) == list(range(1, 115)), "revelation order is not a permutation"
    nper = {}
    for per, lst in NOLDEKE.items():
        for i, s in enumerate(lst):
            nper[s] = (per, i)
    assert len(nper) == 114
    nseq = {s: i + 1 for i, s in enumerate([s for lst in NOLDEKE.values() for s in lst])}
    surahs = []
    for ch in info["chapters"]:
        n = ch["chapter"]
        vs = ch["verses"]
        surahs.append({
            "n": n, "name": ch["name"], "en": ch["englishname"], "ar": ch["arabicname"],
            "type": "Meccan" if ch["revelation"].startswith("Mec") else "Medinan",
            "verses": counts[n - 1] if counts else len(vs),
            "order": order[n - 1], "noldeke": nper[n][0], "nseq": nseq[n],
            "juz": sorted({v["juz"] for v in vs}),
            "sajda": [v["verse"] for v in vs if v.get("sajda")],
            "pages": [vs[0]["page"], vs[-1]["page"]],
        })
    # juz starts for reading plans
    juz = {}
    for ch in info["chapters"]:
        for v in ch["verses"]:
            juz.setdefault(v["juz"], f'{ch["chapter"]}:{v["verse"]}')
    dump(out / "surahs.json", {"surahs": surahs, "juz": [juz[i] for i in range(1, 31)]})
    return surahs


def build_morph_words(out: Path, uthmani):
    """Word-by-word: Arabic, transliteration, English gloss (quran.com), plus
    morphology, root and lemma (Quranic Arabic Corpus)."""
    morph = defaultdict(list)  # (s,v,w) -> segments
    try:
        for line in fetch(MORPH).splitlines():
            if not line or line[0] == "#" or ":" not in line:
                continue
            parts = line.split("\t")
            if len(parts) < 4:
                continue
            loc, form, tag, feats = parts[:4]
            s, v, w, _seg = (int(x) for x in loc.split(":"))
            morph[(s, v, w)].append([form, tag, feats])
    except Exception as e:  # noqa: BLE001
        errors.append(f"Morphology (Quranic Arabic Corpus): {e}")
    roots = defaultdict(list)
    lemmas = defaultdict(list)
    have_wbw = 0
    wbw_fail = 0
    for s in range(1, 115):
        verses = {}
        try:
            if wbw_fail >= 2:
                raise RuntimeError("skipped after repeated failures")
            d = json.loads(fetch(WBW.format(s=s)))
            for vv in d.get("verses", []):
                v = int(vv["verse_key"].split(":")[1])
                ws = [w for w in vv.get("words", []) if w.get("char_type_name") == "word"]
                verses[v] = [[w.get("text_uthmani", ""), (w.get("transliteration") or {}).get("text") or "",
                              (w.get("translation") or {}).get("text") or ""] for w in ws]
            if verses:
                have_wbw += 1
        except Exception as e:  # noqa: BLE001
            wbw_fail += 1
            if wbw_fail == 2:
                errors.append(f"Word-by-word English (quran.com): {e}")
        out_s = []
        nv = len(uthmani[s - 1]) if uthmani else max([k[1] for k in morph if k[0] == s] or [0])
        for v in range(1, nv + 1):
            ws = verses.get(v)
            w = 1
            mw = []
            while (s, v, w) in morph:
                mw.append(morph[(s, v, w)])
                w += 1
            n = max(len(ws or []), len(mw))
            row = []
            for i in range(n):
                ar, tr, gl = (ws[i] if ws and i < len(ws) else ["", "", ""])
                segs = mw[i] if i < len(mw) else []
                if not ar and segs:
                    ar = "".join(x[0] for x in segs)
                root = lem = ""
                for f, t, fe in segs:
                    m1 = re.search(r"ROOT:([^|]+)", fe)
                    m2 = re.search(r"LEM:([^|]+)", fe)
                    if m1 and not root:
                        root = m1.group(1)
                    if m2 and "PREF" not in fe and "SUFF" not in fe and not lem:
                        lem = m2.group(1)
                if root:
                    roots[root].append(f"{s}:{v}:{i + 1}")
                if lem:
                    lemmas[lem].append(f"{s}:{v}:{i + 1}")
                row.append({"a": ar, "t": tr, "g": gl, "r": root, "l": lem, "m": segs})
            out_s.append(row)
        dump(out / "words" / f"{s}.json", out_s)
    if have_wbw < 114 and have_wbw:
        errors.append(f"Word-by-word English: only {have_wbw} of 114 surahs downloaded")
    dump(out / "roots.json", {"roots": roots, "lemmas": lemmas})
    return have_wbw


VREF = re.compile(r"\((\d{1,3})[.:](\d{1,3})(?:-\d{1,3})?\)")


def build_hadith(out: Path):
    done = []
    vindex = {}
    for coll, name, author in HADITH:
        try:
            en = json.loads(fetch(f"{HAPI}/editions/eng-{coll}.min.json"))
            try:
                ar = json.loads(fetch(f"{HAPI}/editions/ara-{coll}.min.json"))
                armap = {h["hadithnumber"]: h["text"] for h in ar["hadiths"]}
            except Exception as e:  # noqa: BLE001
                armap = {}
                errors.append(f"Hadith Arabic {coll}: {e}")
            meta = en["metadata"]
            byb = defaultdict(list)
            search = []
            ranges = []
            for k, sd in (meta.get("section_details") or {}).items():
                try:
                    if int(k) > 0 and sd.get("hadithnumber_first"):
                        ranges.append((float(sd["hadithnumber_first"]), float(sd["hadithnumber_last"]), int(k)))
                except (TypeError, ValueError):
                    pass

            def book_of(h):
                b = h["reference"]["book"]
                if b:
                    return b
                for lo, hi, k in ranges:
                    if lo <= h["hadithnumber"] <= hi:
                        return k
                return 0

            for h in en["hadiths"]:
                b = book_of(h)
                num = h["hadithnumber"]
                txt = (h.get("text") or "").strip()
                arn = h.get("arabicnumber", num)
                grades = [[g["name"], g["grade"]] for g in h.get("grades", [])]
                if not txt and not armap.get(num):
                    continue
                byb[b].append([num, arn, h["reference"]["hadith"], txt, armap.get(num, ""), grades])
                if txt:
                    search.append([num, b, txt])
            books = []
            for b in sorted(byb):
                nm = meta["sections"].get(str(b), "") or ("Introduction" if b == 0 else f"Book {b}")
                arns = [int(float(r[1])) for r in byb[b] if str(r[1]).replace('.', '', 1).isdigit()]
                books.append({"n": b, "name": nm, "count": len(byb[b]), "first": byb[b][0][0], "last": byb[b][-1][0],
                              "afirst": min(arns) if arns else None, "alast": max(arns) if arns else None})
                for r in byb[b]:
                    for m in VREF.finditer(r[3]):
                        sv, vv = int(m.group(1)), int(m.group(2))
                        if 1 <= sv <= 114 and 1 <= vv <= 286:
                            key = int(float(r[1])) if coll == "muslim" else r[0]
                            lst = vindex.setdefault(f"{sv}:{vv}", [])
                            if len(lst) < 40 and f"{coll}:{key}" not in lst:
                                lst.append(f"{coll}:{key}")
                dump(out / "hadith" / coll / f"{b}.json", byb[b])
            dump(out / "hadith" / coll / "search.json", search)
            dump(out / "hadith" / coll / "meta.json", {"id": coll, "name": name, "author": author, "books": books,
                                                      "total": sum(x["count"] for x in books)})
            done.append({"id": coll, "name": name, "author": author, "total": sum(x["count"] for x in books)})
            print(f"  hadith {coll}: {done[-1]['total']}")
        except Exception as e:  # noqa: BLE001
            errors.append(f"Hadith {name}: {e}")
    dump(out / "hadith" / "verses.json", vindex)
    return done


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="site/data")
    ap.add_argument("--skip-words", action="store_true")
    ap.add_argument("--skip-hadith", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    arabic, trans = [], []
    en_texts = {}
    uthmani = None
    for ed, name, key in ARABIC:
        try:
            q = quran_edition(ed)
            repair(ed, q)
            dump(out / "quran" / f"{key}.json", q)
            arabic.append({"id": key, "name": name, "edition": ed})
            if key == "uthmani":
                uthmani = q
        except Exception as e:  # noqa: BLE001
            errors.append(f"Arabic {name}: {e}")
    try:
        dump(out / "quran" / "translit.json", quran_edition(TRANSLIT[0]))
        arabic.append({"id": "translit", "name": TRANSLIT[1], "edition": TRANSLIT[0]})
    except Exception as e:  # noqa: BLE001
        errors.append(f"Transliteration: {e}")
    for ed, short, name, lang, approach, who in TRANSLATIONS:
        try:
            q = quran_edition(ed)
            gaps = repair(ed, q)
            key = ed.replace("-", "_")
            dump(out / "quran" / f"{key}.json", q)
            if lang == "en":
                en_texts[key] = q
            txt = " ".join(v for ch in q for v in ch)
            words = len(txt.split()) or 1
            added = sum(len(m.split()) for m in re.findall(r"[\[(]([^\])]*)[\])]", txt))
            trans.append({"id": key, "edition": ed, "short": short, "name": name, "lang": lang, "approach": approach, "who": who,
                          "dir": "rtl" if lang in ("ar", "ur", "fa") else "ltr", "words": words, "addedPct": round(100 * added / words, 1), **({"gaps": gaps} if gaps else {})})
            print(f"  {short}")
        except Exception as e:  # noqa: BLE001
            errors.append(f"Translation {name}: {e}")

    bias_tests = []
    try:
        bias_tests = faithfulness(Path(__file__).resolve().parent.parent / "site" / "translation-bias.json", trans, en_texts)
    except Exception as e:  # noqa: BLE001
        errors.append(f"Translation faithfulness test: {e}")

    counts = [len(c) for c in uthmani] if uthmani else None
    try:
        build_surahs(out, counts)
    except Exception as e:  # noqa: BLE001
        errors.append(f"Surah list: {e}")
        raise
    wbw = 0
    if not a.skip_words:
        wbw = build_morph_words(out, uthmani)
    related = 0
    try:
        related = build_related(out)
    except Exception as e:  # noqa: BLE001
        errors.append(f"Related verses: {e}")
    hadith = [] if a.skip_hadith else build_hadith(out)

    manifest = {"built": time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime()), "arabic": arabic, "translations": trans,
                "hadith": hadith, "words": bool(wbw) or (out / "words" / "1.json").exists(), "wbwEnglish": wbw, "biasTests": bias_tests or [], "related": bool(related), "errors": errors}
    dump(out / "manifest.json", manifest)
    print(json.dumps({"translations": len(trans), "arabic": [x["id"] for x in arabic], "hadith": [x["id"] for x in hadith],
                      "wbw_surahs": wbw, "errors": errors}, indent=1, ensure_ascii=False))


def build_related(out, top=6):
    """Related verses: for each verse, the verses that share its rarest content words (lemmas with a root),
    weighted by how rare each word is in the Quran. Also catches repeated phrases (shared consecutive lemmas)."""
    verses, roots = {}, {}
    for s in range(1, 115):
        f = out / "words" / f"{s}.json"
        if not f.exists(): return 0
        for v, ws in enumerate(json.loads(f.read_text(encoding="utf-8")), 1):
            lem = [w.get("l") for w in ws if w.get("r") and w.get("l")]
            verses[(s, v)] = lem
            roots[(s, v)] = {w["r"] for w in ws if w.get("r")}
    df = collections.Counter(l for lem in verses.values() for l in set(lem))
    N = len(verses)
    idf = {l: math.log(N / c) for l, c in df.items()}
    inv = collections.defaultdict(list)
    for k, lem in verses.items():
        for l in set(lem):
            if df[l] <= 300: inv[l].append(k)
    rdf = collections.Counter(r for rs in roots.values() for r in rs)
    ridf = {r: math.log(N / c) for r, c in rdf.items()}
    rinv = collections.defaultdict(list)
    for k, rs in roots.items():
        for r in rs:
            if rdf[r] <= 200: rinv[r].append(k)
    rel = {}
    for k, lem in verses.items():
        sc = collections.Counter()
        ls = set(lem)
        for l in ls:
            if df[l] > 300: continue
            for o in inv[l]:
                if o != k: sc[o] += idf[l]
        for r in roots[k]:
            if rdf[r] > 200: continue
            for o in rinv[r]:
                if o != k: sc[o] += 0.5 * ridf[r]
        # phrase bonus: shared lemma bigrams
        bg = set(zip(lem, lem[1:]))
        best = []
        for o, x in sc.most_common(40):
            ol = verses[o]; ob = set(zip(ol, ol[1:]))
            x += 1.5 * sum(idf[a] + idf[b] for a, b in bg & ob) / 2
            # normalise by length so long verses don't dominate
            x /= math.sqrt(max(len(ls), 3) * max(len(set(ol)), 3)) ** 0.5
            best.append((x, o))
        best.sort(reverse=True)
        per, pick = collections.Counter(), []
        for x, o in best:
            if x < 1.5 or per[o[0]] >= 3: continue
            per[o[0]] += 1; pick.append([f"{o[0]}:{o[1]}", round(x, 1)])
            if len(pick) >= top: break
        rel[k] = pick
    for s in range(1, 115):
        n = max(v for (ss, v) in verses if ss == s)
        (out / "related").mkdir(parents=True, exist_ok=True)
        (out / "related" / f"{s}.json").write_text(json.dumps([rel[(s, v)] for v in range(1, n + 1)], ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return sum(1 for r in rel.values() if r)

def faithfulness(bias_path, trans, texts):
    """How faithful is each English translation? Test its own text of the documented problem verses
    (tests in site/translation-bias.json) and record which ones add the documented interpretation."""
    bias = json.loads(Path(bias_path).read_text(encoding="utf-8"))
    tests = [(it["id"], it["title"], t) for it in bias.get("items", []) for t in it.get("tests", [])]
    for tr in trans:
        q = texts.get(tr["id"])
        if not q or not tests:
            continue
        flags, tested = [], 0
        for eid, title, t in tests:
            s, v = map(int, t["ref"].split(":"))
            try:
                txt = q[s - 1][v - 1] or ""
            except IndexError:
                continue
            if not txt.strip():
                continue
            tested += 1
            if t.get("friendsOnly"):
                bad = bool(re.search(r"friend", txt, re.I)) and not re.search(r"protect|all(y|ies)|guardian|patron|helper|supporter", txt, re.I)
            else:
                bad = bool(re.search(t["adds"], txt, re.I))
            if bad:
                flags.append({"id": eid, "ref": t["ref"], "label": t["label"]})
        tr["faith"] = {"tested": tested, "kept": tested - len(flags), "flags": flags}
    return [{"id": eid, "ref": t["ref"]} for eid, _, t in tests]


if __name__ == "__main__":
    main()
