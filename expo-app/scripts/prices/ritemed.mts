/** RiteMED: the prices the maker lists for its own products. */
import { join } from 'node:path';

import { folder, page, plain, save, type Listing } from './common.mts';

const dir = folder('ritemed');
const listings: Listing[] = [];
for (let at = 1, last = 1; at <= last; at++) {
  const { text, read } = await page(join(dir, `products-${at}.html`), `https://www.ritemed.com.ph/products?page=${at}`);
  last = Math.max(last, ...[...text.matchAll(/products\?page=(\d+)/g)].map((found) => Number(found[1])));
  for (const item of text.split(/<a href="(?=\/products\/)/).slice(1)) {
    const path = item.slice(0, item.indexOf('"'));
    const title = /alt="([^"]+)"/.exec(item)?.[1];
    const price = /₱\s*([\d,]+\.\d\d)/.exec(item)?.[1];
    if (title && price) listings.push({ title: plain(title), price: Number(price.replaceAll(',', '')), url: `https://www.ritemed.com.ph${path}`, read });
  }
}
save('ritemed', listings);
