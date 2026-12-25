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
- Powder and granules for suspension are told apart, because the circular names one, the other or both.
- The total of co-amoxiclav, co-trimoxazole and sacubitril with valsartan is accepted when only one row adds up to it.
- Pack size, price, "alcohol-free" and the dispenser of an inhaler are not in the FDA list and are not compared.

Two rows look misprinted in circular 2026-0018 and are kept as printed: naproxen "550 mg (as sodium) or 200 mg (base)", which
2026-0022 prints as 500 mg, and metronidazole "200 mg/mL (as benzoate)".
