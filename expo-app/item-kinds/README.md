# Medicine, vaccine or device

The app never asks the doctor which of these a line is. The words and the registration number say it, and `src/kinds.ts` reads them.
What nothing speaks for is a medicine, and so are supplements. The files here are the source of its lists. `npm run data` packs them.

| File | What it is |
|---|---|
| `device-words.tsv` | Words and pairs of words that only devices have, how sure that is, and in how many names they stand |
| `everyday-devices.tsv` | Our own list of short everyday names, such as "ngt" |
| `used-as-medicines.tsv` | Products with a device's number that patients use like a medicine, picked by hand: tears, nasal sprays, creams |
| `vaccine-brands.tsv` | Brands of vaccines, with the CVX code where the brand has one |
| `questions.json` | The questions that were asked beforehand about the names and words. Nothing is asked while the app runs |

## What counts as what

- **Vaccine:** gives lasting protection of one's own. The name of the illness alone, as in "hepa B" or "flu shot", is the vaccine.
  Immunoglobulins, antisera and antivenoms are medicines, and so is BCG against cancer of the bladder.
- **Device:** objects, supplies, tests and kits. Also what works only physically or on equipment, such as fillers and lens solution.
- **Medicine:** everything else. Tears, dialysis fluid, saline to rinse, petrolatum and water for injection are medicines, as the drug
  classification of the WHO (ATC) has them. Dressings and test strips are devices, also with a medicine in them.

`tests/data/item-kinds-typed.tsv` and `item-kinds-more.tsv` are names as doctors type them. The second was written after the rules, to
find what they missed. They got 82% and then 89% of its two halves right at first, and what was missed was then added. A name that is not known becomes
a medicine: its text goes out unchanged, only without the mark of a vaccine or a device.

## Sources of the words

The list of the FDA Philippines, the names of device types of openFDA, and the short descriptions of HCPCS Level II (January 2027) of
the Centers for Medicare & Medicaid Services, without its dental codes. The names of RxNorm, National Library of Medicine, showed which words
medicines have too. Only single words and pairs are here, no names or descriptions.
