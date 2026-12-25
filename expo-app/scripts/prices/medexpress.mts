/**
 * MedExpress: the list its order page shows, one category and page at a time. The server remembers the
 * page asked for in the session, so asking and loading go in pairs. The price kept is the one on the
 * product's own page: for medicines free of VAT it is lower than the one in the list.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv } from '../../src/drugs/csv.ts';
import { folder, page, plain, polite, save, type Listing } from './common.mts';
import { known, readListing } from './listing.ts';

const site = 'https://medexpress.com.ph';
const dir = folder('medexpress');
let cookie = '';
const listings: Listing[] = [];
for (const category of [1, 2]) {
  for (let at = 1, last = 1; at <= last; at++) {
    const file = join(dir, `${category}-${at}.html`);
    if (!existsSync(file)) {
      if (!cookie) cookie = (await polite(`${site}/order`)).headers.getSetCookie().map((part) => part.split(';')[0]).join('; ');
      await polite(`${site}/order/GetAllMedicines?categoryID=${category}&sortBy=1&pageNumber=${at}&searchMed=`, { Cookie: cookie });
    }
    const { text, read } = await page(file, `${site}/order/LoadPage?deviceSize=xs`, { Cookie: cookie });
    const pages = /Page\s+\d+\s+of\s+(\d+)/.exec(plain(text));
    if (!pages || Number(/Page\s+(\d+)/.exec(plain(text))![1]) !== at) {
      writeFileSync(`${file}.bad`, text);
      throw new Error(`MedExpress category ${category}: page ${at} was not the page sent back`);
    }
    last = Number(pages[1]);
    for (const item of text.split('class="card-wrapper"').slice(1)) {
      const title = /<h5[^>]*>(.*?)<\/h5>/s.exec(item)?.[1];
      const price = /PHP\s*([\d,]+\.\d\d)\s*(?:\/\s*([A-Za-z]+))?/.exec(plain(item));
      const id = /ChooseBetweenDeliveryOrPickUp\((\d+)\)/.exec(item)?.[1];
      if (!title || !price || !id) continue;
      listings.push({ title: plain(title), price: Number(price[1]!.replaceAll(',', '')), each: price[2], url: `${site}/order/GoToProductDetails?medicineID=${id}`, read, rx: category === 2 || undefined });
    }
  }
}
// Only the pages of medicines that can be told apart are asked for.
const list = known(drugsFromCsv(readFileSync(join(import.meta.dirname, '../../../Combined_All_CPR.csv'), 'utf8')));
const priced: Listing[] = [];
for (const listing of listings) {
  if (!readListing('medexpress', listing, list)) continue;
  const id = listing.url.split('=')[1]!;
  cookie ||= (await polite(`${site}/order`)).headers.getSetCookie().map((part) => part.split(';')[0]).join('; ');
  const { text, read } = await page(join(dir, `product-${id}.html`), listing.url, { Cookie: cookie });
  const name = /<h1[^>]*>(.*?)<\/h1>/s.exec(text)?.[1];
  const price = /<h3[^>]*h3-style2[^>]*>\s*PHP\s*([\d,]+\.\d\d)\s*(?:\/\s*([A-Za-z]+))?/.exec(text);
  if (!name || plain(name) !== listing.title || !price) continue;
  priced.push({ ...listing, price: Number(price[1]!.replaceAll(',', '')), each: price[2], read });
}
save('medexpress', priced);
