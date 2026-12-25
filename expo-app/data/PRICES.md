# Medicine prices

`prices.tsv` holds the prices in the app. A card shows the price of that very product; the details
sheet lists every price of the medicine and strength. `mrp.tsv` holds the government's ceilings, typed by hand.
`npm run data` packs the first into `assets/data` (about 77 kB compressed). The app reads that file when the
first medicine is on screen. It never asks a shop anything, and offline it uses the copy kept with the app.

Nothing here is estimated. What could not be read without doubt was left out.

## Sources, all read on 25 December 2026

| Source | What it is | How it was read | Read | Kept |
| --- | --- | --- | --- | --- |
| [MedExpress](https://medexpress.com.ph) | Shop | Order list, then each product's own page. The site has no robots.txt, and its terms say nothing on automated reading | 2,250 listed, 1,249 pages | 1,241 |
| [South Star Drug](https://southstardrug.com.ph) | Shop | Its public product feed, which robots.txt allows, opened in a normal browser | 7,499 | 2,059 |
| [The Generics Pharmacy](https://tgp.com.ph) | Shop | Its public category pages, which robots.txt allows | 1,570 | 615 |
| [RiteMED](https://www.ritemed.com.ph/products) | The maker's own price list | Product list pages. No robots.txt | 171 | 95 |
| [Executive Order 104 (2020)](https://www.officialgazette.gov.ph/downloads/2020/02feb/20200217-EO-104-RRD.pdf) | Government ceiling | Typed from the scanned annex | | 51 |
| [Executive Order 155 (2021)](https://www.officialgazette.gov.ph/downloads/2021/12dec/20211207-EO-155-RRD.pdf), as adjusted by DOH DC 2022-0064 | Government ceiling | Typed from the scanned annex | | 55 |

Together 4,116 prices of 1,265 medicines. Of the 65,066 registrations in force in the FDA list, 23,147 have
at least one shop or maker price for the same medicine and strength, 17,733 from two or more sources, 2,758 for
the brand itself, and 1,140 have a ceiling.

Of EO 104 only the rows were typed that are printed without VAT, or lie outside the groups freed of VAT since. Whether a ceiling has
been changed since is not known; the sheet names the order.

## Not used

| Source | Why |
| --- | --- |
| Watsons | Its terms forbid building a database |
| Rose Pharmacy | robots.txt blocks automated readers, and its terms forbid copying |
| MedsGo, Generika online | Their terms forbid automated reading |
| Pinoymeds | Its terms forbid reproduction |
| medcare.ph, farmaciani.ph | robots.txt forbids everything |
| Mercury Drug, Getmeds | No public prices, or none for prescription medicines |
| DOH Drug Price Reference Index | The site could not be reached |
| DOH DC 2021-0289 | No official copy could be reached |

## What counts as the same medicine

`src/market/identify.ts` reads the FDA entry and the shop's title by the same rules. Ingredients, strength, kind of
form and release must all be equal, and for ampoules and nebules also the content.

- A salt is ignored only when it is in the table there. Metoprolol, perindopril and diclofenac without a named
  salt are never matched.
- A combination never matches one of its ingredients, a chewable tablet never a plain one, drops never a syrup.
- The price of one tablet, mL or gram is worked out only when the page states the pack. When title and description
  disagree, or a single piece costs more than ₱300 on the word of the description alone and no other shop agrees, the
  price is shown without it.
- Offers such as "9 + 1", bundles and kits are left out.

## Whose price a card shows

Only that of the same brand, strength and kind of form. The other prices of the medicine stand in the details.

- Entries without a brand that the FDA list says TGP Pharma, RiteMED or South Star Drug distributes, imports or
  trades carry the price that chain asks under its own name, and the card names the chain: 328 entries.
- Shops do not name the maker. Of 2,612 brands with a price, 2,373 have one maker in the FDA list, so the price is that
  maker's product. For the other 239 the card adds "any maker".

Among products that fit a search equally well, those with a price of their own come first, and generics stay before
brands.

## Columns of `prices.tsv`

source, ingredients, strength, form, release, volume of one ampoule, brand, title on the page, pieces or containers
in the pack, content of one container in mL or g, regular price, price on offer, day read, page.

## Refresh

1. South Star Drug: open `https://southstardrug.com.ph/products.json?limit=250&page=1` and the following pages in
   a browser, and save them as `page-1.json` and so on in `.prices-cache/southstar/`.
2. Run `medexpress`, `ritemed`, `southstar` and `tgp` from `scripts/prices/`, each with `node scripts/prices/<name>.mts`.
   They wait between requests, keep every page in `.prices-cache/`, and go on where they stopped. Delete a source's folder
   there to read it afresh.
3. `node scripts/prices/table.mts` writes `prices.tsv` and lists what was left out in `.prices-cache/left.json`. Read the
   difference before keeping it.
4. `npm run data`, then the tests. Look at the site's terms and robots.txt again before each refresh.
