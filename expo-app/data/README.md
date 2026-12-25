# PhilHealth YAKAP GAMOT list

`yakap.tsv` holds every row of the GAMOT Fixed Fee Schedule (Annex A.2) of two circulars, as printed, with the page it is on:

| Circular | In effect | Preparations | Pages of the circular |
| --- | --- | --- | --- |
| 2026-0018, which updates the list of 2025-0013 | 1 November 2026 (published 17 October 2026, 15 days later, section IX) | 249 | 9 to 15 |
| 2026-0022, which replaces 2025-0013 | 1 January 2027 (section X) | 396 | 31 to 42 |

The app uses the newest list whose first day has come. For a new circular, add a `# list` line and its rows, then run `npm run data`.

The columns up to the fixed fee are the words of the circular. `form` and `content` say the same in a fixed way for
`src/market/yakap.ts`: `|` between forms or salts that are both allowed, ` or ` between two strengths. A row without a form is
never matched: oral rehydration salts (a composition), calcium with vitamin D3 (no form printed) and vaccines (no fee or start yet).

## When a medicine is marked

- Generic name, salt, strength and form are all those of one row. Names and salts are in `src/market/substances.ts`.
- A word that is not known leaves the medicine without a mark.
- A film-coated tablet counts as a tablet. Enteric-coated, delayed-release, modified-release, chewable and dispersible do not.
- A sugar-coated tablet counts as a tablet too. An eye drop solution is not an eye drop suspension.
- Powder and granules for suspension are told apart, because the circular names one, the other or both.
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

## Open questions

The circulars do not settle these, so the entries stay without a mark. They say only that the fixed fee is set "per specific drug
preparation" (2026-0022, IV.D, page 2) and that medicines "NOT included in GAMOT List" are not covered (2026-0022, page 4).
Nothing is said about release, salts or powder in place of granules. Entries are counted in the FDA list of 10 December 2026,
against the list of 1 January 2027.

| Question | Printed in 2026-0022, Annex A.2 | FDA entries |
| --- | --- | --- |
| Is omeprazole as a delayed-release or enteric-coated capsule covered? | "20 mg capsule", "40 mg capsule" (no. 286 and 287, page 38) | 108; another 87 say only "capsule" and are marked |
| Is enteric-coated or delayed-release aspirin covered? | "80 mg tablet", "100 mg tablet" (28 and 29, page 31) | 29; diclofenac is printed as "enteric-coated tablet" by name |
| Is powder for suspension covered where granules are printed? | Cefixime "granules for suspension" (72 and 73), cefuroxime "granules for suspension" (75 and 76), page 33 | 176: cefixime 107, cefuroxime 69 |
| Are granules covered where powder is printed? | Azithromycin "powder for suspension" (39 and 40, page 32) | 4 |
| Is cloxacillin powder for suspension the printed powder for solution? | "250 mg/5 mL (as sodium) powder for solution" (111, page 34) | 4 |
| Is azithromycin as a ready-made suspension covered? | "powder for suspension" (39 and 40, page 32) | 16 |
| Is tamsulosin 400 mcg covered in other forms? | "400 mcg prolonged release film-coated tablet" (348, page 40) | 50 |
| Is tamsulosin 200 mcg covered with a changed release or as a tablet? | "200 mcg (as hydrochloride) capsule" (346, page 40) | 19 |
| Does "rosuvastatin calcium 10 mg" mean 10 mg of rosuvastatin? The same for 16 other medicines | "10 mg (as calcium) tablet" and the like | 68, and 5 of divalproex sodium |
| Is hydrocortisone acetate 1% covered? | "1% cream", "1% ointment" (192 to 195, page 36) | 11 |
| Is an entry that does not name the printed salt covered? | Nitrofurantoin "(as macrocrystals)" (282), metoprolol "(as tartrate)" (264 and 265), prednisolone "(as sodium phosphate)" (308) | 9, 3 and 2 |
| Is the antacid covered as a chewable tablet? | "200 mg + 100 mg tablet" (12, page 31) | 7 |
| Is oral solution covered where syrup is printed? | Salbutamol "syrup" (330, page 40) and others | 7 |
| Are pills with ferrous fumarate in the last 7 tablets covered? | "28-day tablet with 21 active and 7 inactive pills" (160, page 35) | 4 |
| Is doxycycline hydrochloride covered? | "100 mg (as hyclate) capsule" (144, page 34) | 3 |
| Is isosorbide dinitrate 5 mg covered when the entry does not say sublingual? | "5 mg (as dinitrate) sublingual tablet" (219, page 37) | 3 |
| Are eye drops that the FDA list calls a solution covered? | Prednisolone acetate and tobramycin with dexamethasone, "suspension" (310, page 39; 357, page 41) | 3 |
