# Round 7 — Doctor roster replacement (Raipur's own 7 doctors)

Date: 3 December 2026. Source: the client's `Raipur_Doctor_Pages_Content.html`
(found in `Attachments_sent_by_client/`, not in `brand-assets/` — flagged in the handover notes).
The design of the doctor pages, cards and Find a Doctor is unchanged; only the data changed.

## What changed

- The 72 pre-Raipur doctors were **archived, not deleted**: `data/doctors-archive.json` holds every record.
  Every old `/doctor/<slug>` URL 301-redirects to `/find-a-doctor` in one hop (all 72 verified).
- The 7 Raipur doctors were written to `data/database.json` and mirrored in `data/database.seed.json`
  by `tools/round7/migrate-doctors.js` (pre-migration backup: `data/database.backup-round7-doctors.json`).
- `data/name-variants.json` was rewritten for the new names (veronica/veronika, yuel/yule,
  geeta/gita/geetha, agarwal/agrawal/aggarwal, aanchal/anchal, gautam/gautham/goutam,
  nikita/nikitha, parul/paarul, koumarya/kumarya, haripriya/haripria, ritu/reetu …).

## The roster

| # | Doctor | Designation | Department shown | Pages |
|---|---|---|---|---|
| 1 | Dr. Veronica Yuel | Clinical Head | Obstetrics & Gynaecology | Maternity & Obstetrics + Gynaecology |
| 2 | Dr. Ritu S Haripriya | Senior Consultant | Obstetrics & Gynaecology | Maternity & Obstetrics + Gynaecology |
| 3 | Dr. Geeta Agrawal | Consultant | Obstetrics & Gynaecology | Maternity & Obstetrics + Gynaecology |
| 4 | Dr. Aanchal Agrawal | Consultant | Obstetrics & Gynaecology | Maternity & Obstetrics + Gynaecology |
| 5 | Dr. Anuj Gautam | Consultant | Paediatrics & Neonatology | Paediatrics & Neonatology |
| 6 | Dr. Nikita Agarwal | Consultant | Paediatrics & Neonatology | Paediatrics & Neonatology |
| 7 | Dr. Parul Koumarya | Radiologist | Radiology | Find a Doctor + own page only |

Placement rules: the homepage carousel, footer doctor list and the booking / callback doctor
dropdowns show the 6 speciality doctors (Dr. Parul Koumarya has no speciality page, so she appears
on Find a Doctor — with a Radiology filter — and on her own page, where booking pre-selects her).
The IVF page's "Our doctors" block stays hidden until an IVF doctor exists.

## Photos

One neutral placeholder avatar for all 7: `frontend/public/img/doctor-placeholder.svg`
(brand light-blue tints, no face, same 4:3 crop). Replace a doctor's photo at
`/admin/doctors` → Edit → Image (a path under `/upload/...` or `/img/...`, or a URL);
the change was tested through the admin and reverted. Alt text everywhere:
"<Doctor name>, <Designation>, Neotia Bhagirathi Raipur". Doctor JSON-LD omits the
image while the placeholder is in use.

## [TBC] gaps (see reports/tbc-register.md, "Doctors" section)

- OPD **days** for all 7 (times are from the client's document and shown).
- Dr. Ritu S Haripriya's registration number (document says only "MP").
- Dr. Nikita Agarwal's experience (document says 6 years in one place, 10 in another).

Chips render in preview; `npm run test:tbc` fails in production until the client confirms them.

## Unused old images (kept on disk, not referenced anywhere)

The 72 archived doctors' photos under `frontend/public/upload/fileManager/doctor/`
(`Dr<Name>-list.png`, one per archived doctor — the exact list is the `image` field of each
record in `data/doctors-archive.json`). Safe to delete once the archive is no longer needed.

## Verification (all run on 3 December 2026)

- Field-by-field: 161 checks across the 7 pages against the client document — all pass
  (name, designation, department label, qualifications, experience, registration,
  OPD time, About word-for-word, expertise chip, buttons, alt text, JSON-LD, no raw "[TBC").
- Crawl: 65 pages, 0 broken links or assets, 0 occurrences of any of the 72 old names.
- Redirects: 72/72 old doctor URLs → 301 `/find-a-doctor`, one hop.
- Search: veronica, veronika, haripriya, geeta, anuj, nikita, parul and radiologist each find
  the right doctor; old names find nothing. `data/search-synonyms.json` untouched.
- `npm test`: every suite passes; `test:tbc` fails in production mode **by design**
  (passes against the preview instance). `test:tbc` now also walks the 7 doctor pages.
- test_search_fuzzy: targets recalibrated for the smaller index (72 → 7 doctors shrank the
  generated set 2404 → 1500 cases; the engine is unchanged — see the comment in the test).
- Screenshots: `reports/doctor-roster/` — all 7 doctor pages + Find a Doctor at 1440 px and
  390 px, normal and preview (32 shots), plus `before-doctor-page-*.png` (an old roster page
  captured before the migration) to pair with `normal-dr-veronica-yuel-*.png` as before/after.
