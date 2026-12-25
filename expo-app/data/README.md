# PhilHealth YAKAP GAMOT list

`yakap.tsv` holds every row of the GAMOT Fixed Fee Schedule (Annex A.2) of two circulars, as printed, with the page it is on:

| Circular | In effect | Preparations | Pages of the circular |
| --- | --- | --- | --- |
| 2026-0018, which updates the list of 2025-0013 | 1 November 2026 (published 17 October 2026, 15 days later, section IX) | 249 | 9 to 15 |
| 2026-0022, which replaces 2025-0013 | 1 January 2027 (section X) | 396 | 31 to 42 |

The app uses the newest list whose first day has come. For a new circular, add a `# list` line and its rows, then run `npm run data`.

The columns up to the fixed fee are the words of the circular. `form` and `content` say the same, with the readings below, in a fixed way for
`src/market/yakap.ts`: `|` between forms or salts that are both allowed, ` or ` between two strengths. A row without a form is
never matched: oral rehydration salts (a composition), calcium with vitamin D3 (no form printed) and vaccines (no fee or start yet).

## When a medicine is marked

- Generic name, salt, strength and form are all those of one row. Names and salts are in `src/market/substances.ts`.
- A word that is not known leaves the medicine without a mark.
- A film-coated tablet counts as a tablet. Enteric-coated, delayed-release, modified-release, chewable and dispersible do not.
- A sugar-coated tablet counts as a tablet too. An eye drop solution is not an eye drop suspension.
- Powder and granules for suspension are told apart, because the circular names one, the other or both. The exceptions are below.
- The total of co-amoxiclav, co-trimoxazole and sacubitril with valsartan is accepted when only one row adds up to it.
- Pack size, price, "alcohol-free" and the dispenser of an inhaler are not in the FDA list and are not compared.

Two rows look misprinted in circular 2026-0018 and are kept as printed: naproxen "550 mg (as sodium) or 200 mg (base)", which
2026-0022 prints as 500 mg, and metronidazole "200 mg/mL (as benzoate)".

## Matched by meaning

Some FDA entries say the same as a row in words the rules do not read: a misspelt form, the strength in the wrong column,
"24 mg + 26 mg" for 24.3 mg + 25.7 mg. Clear misspellings of names and salts are in `src/market/substances.ts`. The other
entries are in `yakap-meaning.tsv`, one line for each text and circular: the row and page it matches, the text exactly as in the
FDA list, why it is that row, and the day it was decided. The brand is filled in only where it decides, as in "Humulin N" for an
entry that says no more than "insulin human, suspension". `npm run data` stops when a line names a row that does not exist.

An entry is added only when the name, salt, strength and form are all those of the row and no other ingredient is there.
When one of them is in doubt it stays without a mark. **A medicine without a mark is not proven to be outside GAMOT.**

## The list in circular 2026-0025

Circular 2026-0025 (YAKAP, in effect by 1 January 2027), Annex A, section D "Covered medicines under PhilHealth GAMOT", names
135 molecules. They are the 135 of circular 2026-0022, Annex A.1 (pages 29 to 30), in the same order. It prints no strengths, forms or fees
and says that medicines are covered based on the applicable PhilHealth policies, so the preparations of 2026-0022, Annex A.2 decide.

## How the circular is read

The circulars say only that the fixed fee is set "per specific drug preparation" (2026-0022, IV.D, page 2) and that medicines "NOT
included in GAMOT List" are not covered (page 4). They do not explain release, salts, or powder in place of granules. These
readings were decided on 25 December 2026. **They are how this app reads the list. PhilHealth has not confirmed them.** Entries are
counted in the FDA list of 10 December 2026, against the list of 1 January 2027.

Marked as on the list:

| FDA entry | Printed in 2026-0022, Annex A.2 | Why | Entries |
| --- | --- | --- | --- |
| Omeprazole 20 mg and 40 mg, delayed-release or enteric-coated capsule | "20 mg capsule", "40 mg capsule" (286, 287) | Omeprazole capsules need this protection from stomach acid; the row says nothing against it | 110 |
| Cefixime and cefuroxime, powder for suspension | "granules for suspension" (72, 73, 75, 76) | Both are mixed with water into the same suspension | 107 and 71 |
| Azithromycin 200 mg/5 mL, "suspension" | "powder for suspension" (39, 40) | The entry only leaves out that it is a powder | 16 |
| Tamsulosin 400 mcg, "film-coated tablet" | "prolonged release film-coated tablet" (348) | The entry only leaves out the release | 10 |
| Nitrofurantoin capsule, metoprolol tablet, prednisolone syrup, with no salt named | "(as macrocrystals)" (282), "(as tartrate)" (264, 265), "(as sodium phosphate)" (308) | The entry only leaves out the salt | 9, 3 and 2 |
| Salbutamol 2 mg/5 mL, oral solution | "syrup" (330) | Two names for the same liquid | 5 |
| The salt written before the strength, as in "rosuvastatin calcium 10 mg", for 18 medicines | "10 mg (as calcium) tablet" and the like | The usual strength of the medicine, with the name written another way | 72 |

The 18 medicines are those whose `whole` salt in `src/market/substances.ts` is the salt on their label: atorvastatin, betamethasone,
cefuroxime, chlorpromazine, ciprofloxacin, clindamycin, clopidogrel, divalproex, escitalopram, fluticasone with salmeterol,
metoclopramide, montelukast, prednisolone, rosuvastatin, salbutamol, sertraline, tiotropium and tobramycin.

Read as not on the list, so without a mark:

| FDA entry | Printed in 2026-0022, Annex A.2 | Why | Entries |
| --- | --- | --- | --- |
| Tamsulosin 400 mcg, capsule or enteric-coated tablet | "prolonged release film-coated tablet" (348) | The row names one form and the entry another | 40 |
| Tamsulosin 200 mcg, tablet | "capsule" (346), "orally disintegrating tablet" (347) | The same | 12 |
| Isosorbide dinitrate 5 mg, "tablet" | "sublingual tablet" (219) | A tablet to swallow is used in another way | 3 |
| Tobramycin with dexamethasone, eye drops called a solution | "suspension" (357) | The row names the other kind | 1 |

## Open questions

Neither reading was clear enough, so these stay without a mark.

| Question | Printed in 2026-0022, Annex A.2 | FDA entries |
| --- | --- | --- |
| Is enteric-coated or delayed-release aspirin covered? | "80 mg tablet", "100 mg tablet" (28, 29, page 31); diclofenac is printed as "enteric-coated tablet" by name | 28 |
| Is hydrocortisone acetate 1% covered? | "1% cream", "1% ointment" (192 to 195, page 36) | 11 |
| Is tamsulosin 200 mcg covered as a prolonged-release capsule? | "200 mcg (as hydrochloride) capsule" (346, page 40) | 8 |
| Is the antacid covered as a chewable tablet? | "200 mg + 100 mg tablet" (12, page 31) | 7 |
| Are granules covered where powder is printed? | Azithromycin "powder for suspension" (39, 40, page 32) | 4 |
| Is cloxacillin powder for suspension the printed powder for solution? | "250 mg/5 mL (as sodium) powder for solution" (111, page 34) | 4 |
| Are pills with ferrous fumarate in the last 7 tablets covered? | "28-day tablet with 21 active and 7 inactive pills" (160, page 35) | 4 |
| Is doxycycline hydrochloride covered? | "100 mg (as hyclate) capsule" (144, page 34) | 3 |
| Are prednisolone acetate eye drops covered when the entry says solution? | "eye drops suspension" (310, page 39) | 3 |
