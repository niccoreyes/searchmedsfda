# What this version does, compared with the app it replaces

"Before" means `index.html` and `main.js` at the root of this repository. Compared on 25 December 2026 by
reading every control of that app and by writing the same prescription in both.

## The same

- **Finding:** words in any order over the same seven columns, the column menu, Rx, OTC and generic locks, veterinary, supplement
  and device switches, cards and table, sorting, highlighted words. 33 searches give the same drugs over
  the whole list, apart from expired registrations and veterinary products, in the same order when sorted by generic name
  (`tests/search.test.ts`).
- **Adding:** the button, quick add with Enter, a name that is not in the list, a blank medicine.
- **Writing:** every field, order, duplicate, remove, clear all, live preview, copy as text (identical text).
- **Signing:** draw, upload a photo, remove; kept for next time.
- **Getting it out:** picture with the same size, layout and file name, print, and the browser's Print command.
- **Drug list:** newer list from the server, reload by hand, your own CSV by button or by dropping it.
- **Around it:** link to the app, QR code, install, About, link previews.
- **What was stored:** the earlier draft and signature are brought in once and never changed, at the same address only.

## Changed on purpose

| Before | Now |
| --- | --- |
| Expired registrations are listed | Left out, and the count says so |
| Results by generic name, quick add in the order of the list | Best match first: the plain medicine before combinations and look-alike names, then the typed strength, generics before brands |
| Quick add with Enter adds the first match | Adds only a marked row, or the one product with the typed name and strength. Otherwise nothing, and “Tap the one you want” |
| “500mg” and “500 mg” find different lists | The same list; 50 is not found in 500 |
| Nothing found for a misspelt name | Listed names a letter or two away are offered as “Did you mean” |
| 145 veterinary products with VR and VRP numbers are listed among human medicines, and brands such as Levetiracetam with “vet” in the name are hidden with them | A registration number that starts with V, or a veterinary class, makes a product veterinary. Hidden until its chip is on |
| Quick add also finds veterinary products and devices | Follows the search filters, and says how many it hides |
| Save and Load keep one draft | The unfinished form is kept by itself. Save keeps the prescription under the patient, encrypted, and needs a name and a medicine or lab test. Without them it goes to the field |
| Print and Picture stand on the form | They are one tap further, on View page |
| Print and Picture ask nothing | When the patient, the prescriber's name or PRC number, a quantity, directions or the signature is missing, a sheet lists it first and leads to the field. Print anyway goes on without it |
| Share gives the app's address, from the top of every screen | On phones it is in About. The page has Send, which opens the phone's share sheet with the pages as pictures, or as a PDF in the phone apps. Those file names leave out the patient |
| Results come in pages of 25 to 200 | More come while scrolling. For the keyboard, a button at the end adds them |
| A tap on a result card adds the medicine | A tap opens its details with prices. The button adds |
| The drug class can be searched but is not shown | Shown on cards, in the table and in quick add |
| Tabs on every width | From 840 wide, a side bar has one entry for each kind of document: Rx, with search and prescription side by side, Labs and About |
| The page can be opened from a file, without a build | Needs `npm run build:web` |

## New

- **Lab requests:** typed one by one or as a list, with LOINC codes, preparation from the laboratory's guidelines, Hi-Precision packages, shorthand or full names, instructions the doctor can change and keep, and a page of their own. A list is read as doctors write it, with commas, spaces or slashes, and with package names. A line that is not clear stays as typed and asks what is meant. Changed instructions say so when they are not printed. See `labs/README.md`.
- **GAMOT mark and filter:** medicines on the PhilHealth YAKAP GAMOT list, by generic name, salt, strength and form, or matched by meaning where the FDA entry words them differently. The list in effect is chosen by the date. See `data/README.md`.
- **Medicine details:** prices read from three shops and a maker's list, each with its provider and date, the same brand first and then other brands of the same medicine and strength, and government ceilings apart. See `data/PRICES.md`.
- Works without a connection after one visit, saved patients, voice entry, shorthand suggestions in Sig, a suggested quantity worked out from the sig, undo, dark appearance, months and days for a child's age.
- **Chips for the sig:** how much, where, how often, when and how long, by dosage form, tapped one after another or narrowed by typing, without a connection. They are common wording, not dosing advice, and none is picked. Syrups, oral drops and injections get no amount: the doctor types it. The doctor's own sigs for the same medicine, strength and form come first, read from saved prescriptions while these are unlocked.
- **Health records:** opens from a record system, or connects to one, with SMART on FHIR, and sends orders back. Browsers only. See `README.md`.

## Not tried yet

Real phones, also with their own share sheet, screen readers, paper, and the Android and iPhone apps beyond a simulator.
