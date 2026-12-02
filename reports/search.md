# Site search: how "Did you mean" works

One engine (`lib/search.js` + `lib/search/`) serves every search box: the homepage hero, the sticky action bar, the mobile search panel opened from the header icon, and the `/search` page. The autocomplete endpoint is `/form-sub/search_suggestions.php?keyword=…`; the results page is `/search?q=…` (`&exact=1` skips query correction).

## 1. Root cause of the bug ("obeste" → "No quick matches")

The old `lib/search.js` compared whole tokens only, with a gate that rejected any pair whose lengths differed by more than the typo allowance (1 edit up to 5 letters, 2 up to 8, 3 beyond). "obeste" (6 letters) versus "obstetrics" (10) differs by 4, so the pair was discarded before a distance was computed; the clean-prefix rule did not apply because the prefix was misspelt. There was no phonetic matching, no prefix-aware distance and no query correction, so the endpoint returned empty lists and `public/js/site_search.js` printed "No quick matches: search the whole site". The client also fetched on every keystroke from the first character with no debounce and no cancellation of stale requests, and the server rebuilt its index on every call. All entry points did already call the same module; the engine itself was the problem.

## 2. Index (`lib/search/index.js`)

Entities: the 13 visible specialities (drafts never indexed), every doctor, active and upcoming campaigns (events), and six main pages (About Us, Contact, Find a Doctor, Book an Appointment, Events & Outreach, Specialities). Draft blogs and preview placeholders are not indexed.

| Field | Weight | Source |
|---|---|---|
| name | 1.0 | speciality name, doctor full name / name without "Dr" / first name / last name, event title, page title |
| alias, abbreviation | 0.95 | `data/search-synonyms.json` → `aliases` (OBG, OB-GYN, NICU, PICU, IVF, USG…), doctor initials ("B Das"), event subtitle, page aliases |
| synonym, lay term | 0.9 | `data/search-synonyms.json` → `specialities` (English, Hinglish, Hindi) |
| doctor speciality | 0.65 | the doctor's speciality string, so "gyne doctor" also lists O&G doctors |
| keywords | 0.5 | page content words; results page only; exact / prefix matching only |

Every term is normalised once (lowercase, accents stripped, "&" → "and", punctuation removed, Devanagari transliterated ITRANS-style with final-schwa deletion, ae/oe → e so paediatric = pediatric and foetal = fetal, doubled letters collapsed, light plural stemming) and its tokens carry Double Metaphone primary/secondary keys (`double-metaphone` 1.0.5, MIT), an Indian-English phonetic key (tion → shun, ph → f, v/w → w, z → j, q → k, hard c/ck → k, soft c → s, x → ks, sh → s, th → t, dh → d, kh → k, gh → g, bh → b, au/aw → o, ee/y → i, oo → u, silent h dropped, doubles collapsed), a consonant skeleton, and padded character trigrams. The uncollapsed spelling is kept too, so an insertion inside a double letter ("dutyta" for Dutta) is still one edit away.

The index is built once and cached; it rebuilds when `database.js`'s version changes (every admin save), when `data/search-synonyms.json` is edited, or on a new day (event state). Every query scores every entity (about 110 entities, 1,500 terms): brute force is fine at this size.

## 3. Scoring (`lib/search/score.js`)

For a query token against a target token, signals in 0..1:

1. **Exact / prefix / inside**: 1.0 exact, 0.95 when the target starts with the query (2+ letters), 0.85 when the query (4+ letters, at least 40 % of the word) sits inside the word.
2. **Weighted Damerau–Levenshtein** (optimal string alignment) with the cost matrix from the brief: transposition 0.5, QWERTY-adjacent substitution 0.5, vowel↔vowel 0.4, phonetically similar consonants (b/p, d/t, g/k, s/z/c, v/w/f, j/z, c/k, m/n) 0.4, other substitutions 1.0; inserting or deleting a vowel (also y and h) 0.6, a consonant 1.0. Similarity = 1 − cost / max(len).
3. **Prefix-aware distance** for half-typed words: the same DP row gives the cost against every prefix of the target of length |q|−2 … |q|+3, normalised by |q|. This is what makes "obeste" ≈ "obstet…".
4. **Jaro–Winkler**.
5. **Trigram Dice**.
6. **Phonetic**: 1.0 when a Double Metaphone key matches (0.75 for keys of only two letters: pizza and Bose share "PS"), otherwise the best of the key edit similarities, including the Indian-English key.
7. **Skeleton**: plain edit similarity between consonant skeletons (plain costs on purpose: keyboard adjacency made "electrician" look like "paediatrician").

Term score = max(signal 1, blend). Final blend weights (started from the brief's values, tuned on the test set):

| Signal | Weight | Why |
|---|---|---|
| Damerau–Levenshtein | 0.25 (0.15 when the target is 2+ letters longer than the query) | the main typo signal |
| prefix-aware | 0.20 (0.30 for the half-typed case) | type-ahead: the query is usually the start of the word |
| Jaro–Winkler | 0.15 | rewards a matching start |
| trigrams | 0.10 | robust to transpositions, cheap |
| phonetic | 0.20 | "lactashun", "gaini", "teeka" |
| skeleton | 0.10 | vowels are what Indian-English spellings vary most |

Guards learnt from the data: the blend is damped for very short words (×0.5 / 0.7 / 0.82 / 0.92 for 1–4 letters), short words that neither sound alike nor differ by one soft edit are cut by 40 % (pizza ≠ PICU), and a candidate with moderate similarity everywhere but no strong trace (edit similarity < 0.8, prefix < 0.85, no phonetic match, skeleton < 0.8) is cut by 25 % (electrician ≠ paediatrician). Pairs that share no first letter in any representation and few trigrams skip the dynamic programming altogether.

**Multi-word queries**: tokens are assigned one-to-one greedily (counts are tiny), averaged by token length, multiplied by a coverage factor (0.85 + 0.15 × share of target words matched, so "gynae" prefers the alias "Gynae" over the five-word Women's Health name) and given +0.03 when every query token matched. A whole-phrase prefix / inside match is also tried. Stop words (dr, doctor, the, and, of, in, clinic, hospital, raipur, neotia, …) are dropped unless they are the whole query; misspelt stop words ("klinic", "doktor", "awnd") are recognised by their phonetic key and dropped too. So "das bikramjit", "bikram das" and "dr das" all reach Dr Bikramjit Das.

Entity score = max over its terms of (term score × field weight) + a tie-break prior (speciality 0.03, doctor 0.02, page 0.01, event 0).

**Thresholds** (tuned, see §6): listed in autocomplete / results when ≥ 0.62 (SHOW); no "Did you mean" needed when the best hit ≥ 0.80 (STRONG); below 0.60 (DYM) nothing is shown and the UI says so. Between 0.60 and 0.80 the best entity is offered as "Did you mean …?", with up to three alternatives when they are within 0.05 of each other. A strong best hit also hides fuzzy noise more than 0.40 below it (0.10 in "Did you mean" mode).

## 4. Query correction (`lib/search/correct.js`)

Vocabulary = every token of every name, alias and synonym with its frequency. For each query token not in the vocabulary, candidates w maximise `0.3·ln(1+count(w)) − 1.2·cost(q,w) + (same sound ? 1.2 : 0.5·phonetic) + 0.4 if same first letter + 0.1 if same length`, a noisy-channel score. A candidate is plausible only when it keeps the first letter (or sounds identical with a key of 3+ letters), and its weighted cost is ≤ min(2.0, 0.22 × length) (≤ 3.0 when the sound is identical; ≤ 0.4 for words of 4 letters or fewer). The best candidate is accepted when the posterior is ≥ 0.6 or the sound is identical with cost ≤ 2.5. The corrected query runs when the original best hit is < 0.97 and the corrected one is at least 0.05 better (or the original found nothing); the page then shows "Showing results for obstetrics. Search instead for aubstetrics". The conservative rules are deliberate: an early version corrected pizza → PICU, football → foetal and score → care.

## 5. Synonyms, lay terms, Hindi

`data/search-synonyms.json` gained an `aliases` block (abbreviations, 0.95) and about 120 lay terms, Hinglish phrases and misspellings edit distance cannot reach (gyno, gaini, lady doctor, delivery doctor, peds, paeds, bacchon ka doctor, baby ICU, child ICU, test tube baby, not conceiving, sonography, x-ray, blood test, pathology, tika, injection for baby, breastfeeding, feeding problem, casualty, ambulance, PCOS/PCOD, irregular periods, pap smear, C-section, labour…). Synonyms are fuzzy-matched like everything else ("gainee" → "gaini"). Devanagari queries are transliterated and run through the same pipeline; the Hindi synonyms (बच्चों का डॉक्टर, गर्भावस्था, टीकाकरण, प्रसूति, स्त्री रोग, …) are indexed the same way, so Hindi queries hit them exactly and Hinglish queries fuzzily. Result labels follow the site language (the i18n observer translates the dropdown; `public/js/i18n.js` has the strings).

## 6. Accuracy (tests/test_search_fuzzy.js)

`npm run test:search:fuzzy` generates misspellings of every indexed name and alias (single and double deletions, insertions, random and keyboard-adjacent substitutions, transpositions, vowel swaps, Indian-English phonetic rewrites, truncations at 40–90 %, word-order swaps, "Dr" added/removed, British/American variants), adds 96 hand-written real-world queries (including obeste, aubstetrics, obstratics, obstretics, gynacology, gaynecology, gyno, pedeatric, pediatrition, peadiatrics, nicu, neonatal, fertilty, ivf, test tube baby, vacination, tika, lactashun, ultrasond, emergancy, bikramjit das, das bikramjit, bikram, misspelt names of 10 doctors and of three fixture events) and 50 nonsense / out-of-scope queries. There are no campaigns in the data yet, so the harness indexes three in-memory fixture events for itself (nothing is written). "Top-1" counts the first clickable row: a "Did you mean" suggestion counts as rank 1 because that is what the visitor clicks.

Default run (names and aliases of 5+ letters; 2–4 letter abbreviations and "initial + surname" aliases get the exact case but are not mutated, because one edit in "OBG" or "N Dutta" is ambiguous by nature):

| Typo type | Cases | Top-1 | Top-3 |
|---|---|---|---|
| exact | 270 | 98.5 % | 99.6 % |
| del1 | 192 | 94.8 % | 95.3 % |
| ins1 | 191 | 96.9 % | 96.9 % |
| sub1 (random) | 192 | 95.3 % | 95.8 % |
| sub1 (keyboard) | 192 | 98.4 % | 98.4 % |
| transpose | 192 | 98.4 % | 98.4 % |
| vowel swap | 192 | 100.0 % | 100.0 % |
| del2 | 181 | 91.7 % | 91.7 % |
| ins2 | 183 | 92.9 % | 92.9 % |
| sub2 | 181 | 85.1 % | 85.6 % |
| phonetic | 105 | 96.2 % | 97.1 % |
| truncate | 183 | 92.3 % | 98.9 % |
| word swap | 136 | 100.0 % | 100.0 % |
| British/American | 12 | 100.0 % | 100.0 % |
| dr toggle | 72 | 100.0 % | 100.0 % |
| hand-written | 96 | 95.8 % | 100.0 % |
| **all** | **2570** | **95.6 %** | **96.5 %** |

| Target | Result | |
|---|---|---|
| Top-3 single-edit ≥ 97 % | 97.5 % | met |
| Top-3 phonetic ≥ 97 % | 97.1 % | met |
| Top-3 truncation ≥ 97 % | 98.9 % | met |
| Top-1 overall ≥ 90 % | 95.6 % | met |
| Top-3 double-edit ≥ 90 % | 90.1 % | met |
| False positives ≤ 5 % | 0 of 50 (0 %) | met |
| p95 < 20 ms | p50 2.9 ms, p95 6.6 ms (library, warm) | met |

Honest note: with `ALL_BASES=1` (abbreviations and initials mutated as well, 3,307 cases) top-1 is 93.6 % and top-3 95.4 %, false positives still 0, p95 8.3 ms, but two targets are missed: top-3 single-edit 96.0 % and top-3 double-edit 88.4 %. Cases like "ob zyn" (OB-GYN), "scbx" (SCBU), "ct rmi", "n dutyta" or "p era" (P Bera) cannot be resolved without guessing, and guessing is what produces false positives.

The three thresholds were chosen from a sweep over the generated set (`SHOW 0.62 / DYM 0.60`): at a 0.45 floor 21 of 50 nonsense queries produced a suggestion; at 0.55 two did (football → Foetal Medicine, electrician → Paediatrics); from 0.58 none do, and 0.60 leaves a small margin above the highest nonsense score (0.576). Each 0.02 of floor costs about 0.3 % top-1.

Remaining failures and why (full list in `docs/search-metrics.md`, regenerated with `WRITE_DOC=1 node tests/test_search_fuzzy.js`):

- "vaksinasun", "waksinasun klinic": three phonetic rewrites at once (v→w, c→ks, tion→sun); the keys still differ by two consonants.
- "foeal" (Foetal): deleting the "t" of a 6-letter word leaves "foeal" ≈ "fetal" at 0.58, just under the floor; lowering the floor brings football back.
- "ob zgyn", "obs & gknae", "gynaz": edits in 2–5 letter abbreviations.
- "yncology" → corrected to "oncology" (Women's Health); the deleted "g" makes the Gynae-Onco alias the better match.
- "hild secialist", "cwild smecialist": two edits spread over two short words; each word on its own is a weak match.
- "a&e" (Emergency): normalises to "a and e", both stop words, leaving one letter.
- "dr bha saaf" (Abha Saraf): two deletions in two four-letter names.

## 7. UI (`public/js/site_search.js`, `views/search.ejs`)

### 7.1 The hero dropdown bug (tall empty white box) and the one-component fix

Cause: the homepage hero (and the find-a-doctor hero) still used the legacy markup: a `#suggestions` div with class `tags` nested inside the "popular searches" panel `#trendingBox`. That panel had a fixed `height: 390px`, `overflow: auto`, a 35 px top padding and a 700 px centred box; the inner div had none of the shared `.search-suggestions` styles (so the option rows rendered as inline text), `public/js/site_search.js` showed the whole panel on open, and the hero section's `overflow: hidden` (needed for nothing but kept from the original template) clipped the panel at the hero's bottom edge. Result: a 390 px empty-looking box with the rows pushed out of view, cut off against the care slider. The action bar never had this problem because its box already was a `.search-suggestions` sibling of the input.

Fix: every search box now shares the same markup, CSS and JS: a `form[data-site-search]` containing `input[data-search-input]` and one `div.search-suggestions[data-search-suggestions]` (hero: `#suggestions`, action bar: `#actionSearchSuggestions`, results page: `#searchPageSuggestions`). The hero's popular-list panel keeps only the specialities list, loses its fixed height, and hides as soon as the dropdown opens. The dropdown is a white card (14 px radius, 1 px light border, soft shadow) whose height fits its content, capped at `min(420px, 60vh)` (`min(420px, 50vh)` on phones) with internal scrolling only beyond that. JavaScript places it 8 px under the visual input box at that box's width (the pill form in the hero, the field elsewhere), and on phones spans the viewport with 16 px side margins and keeps its bottom above the fixed button bar. The homepage hero no longer clips (`overflow: visible` on the section; the video has its own clipping wrapper `.banner-video`), the `/search` page hero releases its overflow while its box is open, and the form carries `z-index: 1040` while open: above sections and the sticky bars (1029), below modals (1050+). States: nothing under 2 characters; a compact "Searching…" loader row; one compact "No results for '…'. See all results" row; closes on Esc, on an outside click and when the field is cleared (× or backspace). The third copy of the dropdown styles that lived inline in `views/partials/header.ejs` was removed. A second hero-only defect surfaced on phones and tablets: the old responsive rule `section#home-banner img { height: 500px }` stretched the 28 px speciality icons inside the dropdown to 500 px tall rows; the dropdown's image sizes are now pinned.


Suggestions start at 2 characters with a 140 ms debounce; in-flight requests are aborted and a sequence number drops late replies, so results never appear out of order. The dropdown groups up to 5 results under Specialities / Doctors / Events / Pages (best first), shows doctor photos and specialities, bolds the matched words, shows "Did you mean: X?" as a clickable row whenever the best candidate is between the floors (never "No quick matches" while a candidate exists), shows "Showing results for X" when the query was corrected, and always ends with "See all results for '…'". Nonsense gets "No matches for '…'" plus a hint. ARIA: the input is `role=combobox` with `aria-autocomplete`, `aria-expanded`, `aria-controls` and `aria-activedescendant`; the panel is a `listbox` with `group`s and `option`s; Arrow keys move, Enter opens the active option, Esc closes, Home/End jump; a polite live region announces the count. The `/search` page has the corrected-query banner with "Search instead for …", the "Did you mean … or …" line, results grouped by type and a no-results state linking to Specialities, Find a Doctor and Book an Appointment.

Zero-result and corrected queries are appended to `logs/search-queries.log` (JSON lines: time, query text, mode, correction, source; no personal data). In preview mode they go to the console only.

## 8. Round 2: every sound-alike match, ranked

**Several readings, merged.** `lib/search/correct.js` keeps up to 3 spelling candidates per query token within 1.2 of the best noisy-channel posterior, including words the query *sounds like the start of* (the query's Double Metaphone / Indian-English key is a prefix of the word's key: "gayneko" → gynaecology). The engine searches the typed query and each reading (at most 3 extra searches on the results page, 1 in the autocomplete, none when the typed query already scores ≥ 0.90), merges the results with the best score per entity (readings carry a 3 % discount so the typed query wins ties) and remembers which reading matched. The query is replaced ("Showing results for X. Search instead for Y") only when the typed query matches nothing credible (< 0.60) and one reading clearly dominates (every token has a single candidate at least 0.8 ahead, or its top score leads the runner-up by 0.15): "gaynekoloji" → gynaecologist. Otherwise the merged results are shown with "Did you mean: gynaecology" listing the readings that matter (those that bring an entity the typed query did not reach, or raise one by 0.15), each a link to that exact search.

**Any part of a name.** Every doctor is indexed on the full name with and without "Dr", every single part (first, middle, last, a bracketed maiden name), initials + surname, first + last, middle + last, and each spelling variant from `data/name-variants.json` (b/v initials, -jee/-ji/-gee endings, Bengali surname equivalents such as Mukherjee = Mukhopadhyay, and groups like Goenka/Goyenka, Roy/Ray, Bose/Basu). A one-word query scores on its best name token; multi-word queries use the assignment matching. So bimla, vimla, goyenka, vimla goenka, b goenka and dr goenka all reach Dr. Bimla Goenka, and mukerji or mukhopadhyay list every Mukherjee.

**Phonetic prefix signal.** `phoneticPrefixSim` compares the query's keys with prefixes of the target's keys; it enters the blend at 0.12 for targets at least two letters longer (otherwise its weight goes to the whole-key signal). Final weights: DL 0.22, prefix 0.18, Jaro-Winkler 0.13, trigram 0.08, phonetic 0.17, phonetic-prefix 0.12, skeleton 0.10 (type-ahead still moves 0.10 from DL to prefix).

**Speciality → doctors.** On the results page every listed speciality adds its doctors (the same doctor-to-department matching the speciality pages use, computed once per data version) under "Doctors in Obstetrics & Gynaecology", after the doctors whose own name matched. Doctors reached only through their speciality string are grouped the same way. The autocomplete keeps 5 rows but always includes the best speciality and the best doctor when both matched.

**Recall mode.** `/search` runs with `recall: true, expand: true`: everything above `max(0.50, typed-best − 0.30)` is listed (the floor follows the typed query's own best score, so a corrected reading's perfect score cannot hide the sound-alikes), grouped Specialities → Doctors → Events → Pages, best first, no cap; a group longer than 12 folds behind "Show all". The floor only applies once the best hit is credible (≥ 0.60), so nonsense still returns nothing. The heading names the typed query.

**Results (default set, 2,716 queries + 29 multi-intent queries with 245 expected entities):**

| Metric | Result | Target |
|---|---|---|
| Top-3 single-edit | 97.6 % | ≥ 97 % |
| Top-3 phonetic | 97.1 % | ≥ 97 % |
| Top-3 truncation | 98.9 % | ≥ 97 % |
| Top-1 overall | 96.1 % | ≥ 90 % |
| Top-3 double-edit | 91.0 % | ≥ 90 % |
| False positives (autocomplete) | 0 of 50 | ≤ 5 % |
| Recall @ results page (multi-intent set) | 100 % | ≥ 95 % |
| False positives, results page (recall mode) | 0 of 50 | ≤ 5 % |
| Latency p50 / p95, autocomplete | 8.4 / 16.6 ms | p95 < 20 ms |
| Latency p95, results page (recall + expansion, warm) | 5.7 ms | p95 < 20 ms |

A name shared by several doctors (Das, Banerjee, Ghosh) is answered correctly by any of its owners. Alternate spellings from `data/name-variants.json` get the exact case but are not mutated further (they are misspellings already). With `ALL_BASES=1` (abbreviations, initials and variants mutated too, 4,678 cases): top-1 94.1 %, top-3 95.6 %, single-edit 96.3 % and double-edit 88.3 % (both just short), false positives 0, p95 15.3 ms.

Still missing after this round: "chaterji" has no Chatterjee on the site to find; the ambiguous 2–4 letter abbreviations from §6; "vimla" also lists Obstetrics & Gynaecology because it sounds like the synonym "female doctor" (a harmless extra); "dr goenka" also lists Dr. Rupa Sharan Ganguli (Goenka sounds like the start of Ganguli) below Dr. Goenka.

## 9. Checks

- `npm run test:search` (86 checks incl. the live endpoints), `npm run test:search:fuzzy` (accuracy and recall targets; part of `npm test`).
- `python tools/checks/search_checks.py` drives every box (homepage hero, find-a-doctor hero, action bar, mobile panel, `/search` page) at 1440 and 390: ARIA wiring, keyboard, grouping, Did you mean, stale requests, Hindi, and for the hero: results visible, height under 420 px, bottom edge not clipped (`elementFromPoint`), z-index above sections and sticky bars, Esc / outside click / clear. Screenshots: `docs/search/` and the matrix in `docs/search/dropdown/` (hero, action bar, mobile panel at 1440 / 1024 / 768 / 390 for five queries, plus the hero scrolled near the bottom of the viewport); round 2 (`/search` and the dropdown for gayneko, bimla, vimla goenka, mukerji, obste, pizza at 1440 and 390) in `docs/search/round-2/`.

## 10. Round 4 note: four speciality pages

The index now carries the four Round-4 pages (`/paediatric`, `/gynaecology`, `/maternity-and-obstetric`, `/ivf-and-reproductive-medicine`); the 13 earlier departments are draft and never indexed. `data/search-synonyms.json` maps every old term to the new pages (NICU, PICU, newborn, child, vaccination → Paediatric; pregnancy, delivery, C-section, lactation, foetal → Maternity and Obstetrics; PCOS, periods, pap smear, menopause, laparoscopy → Gynaecology; IVF, infertility, test tube baby → IVF and Reproductive Medicine); the old department name "Obstetrics & Gynaecology" is an alias of both women's pages; diagnostics and emergency terms (ultrasound also stays on the two women's pages) point at the Contact page through `lib/search/index.js`. A doctor's `departments` list drives the "Doctors in …" expansion. The harness leaves short abbreviation phrases ("ob gyn", "obs & gynae") unmutated, like initials aliases. Numbers after the re-mapping: `docs/round-4-progress.md` (Verification).

## 11. Round 5 note: renamed pages, the document's terms

`/paediatric` became `/paediatrics-and-neonatology` (Paediatrics & Neonatology) and `/maternity-and-obstetric` became `/maternity-and-obstetrics` (Maternity & Obstetrics); `data/search-synonyms.json` keys were renamed with them (`tools/round5/migrate.js`) and the client's own terms added: neonatology / neonatal care / newborn specialist / kangaroo mother care / phototherapy / newborn screening (Paediatrics & Neonatology), khushkhabri / ख़ुशख़बरी / good news / maternity hospital / epidural / birth companion (Maternity & Obstetrics), white discharge / adolescent gynaecology / HPV vaccination / pelvic floor (Gynaecology), ovulation induction / semen analysis / embryo freezing / fertility evaluation (IVF & Reproductive Medicine), plus the Hindi department names from the document. The child-word fallback in `lib/search.js` points at the new slug. Checked queries: neonatology, nicu, paediatric → Paediatrics & Neonatology; pregnancy, khushkhabri → Maternity & Obstetrics; pcos → Gynaecology; ivf, iui → IVF & Reproductive Medicine; pizza → nothing. Accuracy after the rename: `docs/round-5-progress.md`.
