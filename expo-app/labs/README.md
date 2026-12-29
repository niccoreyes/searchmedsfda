# Lab tests

Tables behind the lab request. `npm run data` packs them into `assets/data/labs.pack` and `labs.packgz`.

| File | What it holds | Where it comes from |
| --- | --- | --- |
| `tests.tsv` | Common tests as doctors write them: id, name, shorthand, other names, LOINC codes, preparation, what affects the result, name on the guideline site, tests it includes | Written for this app |
| `directory.tsv` | The other tests of the laboratory, in the same columns | Names from the [guideline site](https://labtestpreparation.healthonlineasia.com/online-search), read 2026-12-25 |
| `packages.tsv` | Packages: id, name, laboratory tests, imaging, optional tests | [Hi-Precision Diagnostics](https://www.hi-precision.com.ph/packages-health-test), read 2026-12-25 |
| `loinc.tsv` | Commonly requested LOINC tests: code, official name | LOINC 2.83, made by `scripts/extract-loinc.mts` |

## Rules

- The preparation column holds short facts in our own words. The text of the guideline is not copied here, and the app does not link to it: it needs no outside page.
- The doctor reads the preparation, may change it, and may print it for the patient. Write what to do ("Fast 8–12 hours, water allowed."), never whom to ask. Medicines and food that change the result go in their own column, which is not printed.
- Empty preparation with a guideline name means that the guideline asks for nothing.
- Another name that starts with `~` only says what the test is for ("gout") or names more or less than it ("BNP"). It finds the test, but a typed line with it asks the doctor.
- Shorthand is what goes on the request, so it must mean one test only and have no comma. Leave it empty when the name is short.
- "Most requested" is worked out by `scripts/build-lab-data.mts` from the packages and from the order of `loinc.tsv`. On the device, what the doctor asks for often comes first.
- A test without a LOINC code has none that fits exactly. It is saved with its name only. Never guess a code.
- LDH has none on purpose. LOINC 2.83 discourages 2532-0, because the normal ranges of the two methods differ threefold, and lists 14804-9 (lactate to pyruvate) and 14805-6 (pyruvate to lactate) instead. The laboratory only says "kinetic", which does not tell the direction. Both can still be chosen by name. Records saved with 2532-0 keep it; a new request made from one does not take it over.
- Only codes that LOINC means for orders are used (`ORDER_OBS` is Order or Both), and only active ones. `scripts/extract-loinc.mts` stops at any other.
- Ordered by name for that reason, because no code for ordering surely fits: Silica Clotting Time (the others are ratios), 24-hour urine albumin (the others are concentrations, or microalbumin with a detection limit), PSA Health Index (its panel, 53764-7, already means free with total PSA) and Spirometry (18759-1 is named a spirometry study, but its component in 2.83 is polysomnography).
- The A/G ratio has no code in TPAG: it is worked out from the albumin and globulin that are ordered.
- A code that is taken out here also goes into `RETIRED` in `src/rxDate.ts`, so that a repeated request does not bring it back.
- Left out of `directory.tsv`: stains and markers that only pathologists request, tests marked unavailable, paternity, animal and water tests, and research kits.
- The packages can change at any time. The app suggests one and never states a price.

## LOINC

This material contains content from LOINC (http://loinc.org). LOINC is copyright © Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC) Committee and is available at no cost under the license at http://loinc.org/license. LOINC® is a registered United States trademark of Regenstrief Institute, Inc.

`loinc.tsv` is a part of LOINC version 2.83, codes and names unchanged. The licence is in `LOINC-LICENSE.txt`. To renew it, download the release from loinc.org and run:

    node scripts/extract-loinc.mts Loinc_2.83.zip
