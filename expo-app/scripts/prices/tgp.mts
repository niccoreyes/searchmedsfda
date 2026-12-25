/** The Generics Pharmacy: the public category pages of its web shop. */
import { join } from 'node:path';

import { folder, page, plain, save, type Listing } from './common.mts';

const dir = folder('tgp');
const listings: Listing[] = [];
for (const category of ['prescription-medicines', 'over-the-counter-medicine', 'vitamins']) {
  for (let at = 1, last = 1; at <= last; at++) {
    const url = `https://tgp.com.ph/product-category/${category}/${at > 1 ? `page/${at}/` : ''}`;
    const { text, read } = await page(join(dir, `${category}-${at}.html`), url);
    last = Math.max(last, ...[...text.matchAll(new RegExp(`/${category}/page/(\\d+)/`, 'g'))].map((found) => Number(found[1])));
    for (const item of text.split('<li role="none" class="product-col').slice(1)) {
      const title = /class="product-loop-title"\s+href="([^"]+)">\s*<h3[^>]*>(.*?)<\/h3>/s.exec(item);
      const price = /<span class="price">(.*?)<\/span>\s*(?=<div class="add-links-wrap"|<\/div>)/s.exec(item)?.[1];
      if (!title || !price) continue;
      const amounts = [...plain(price.replace(/<span class="screen-reader-text">.*?<\/span>/gs, '')).matchAll(/₱\s*([\d,]+\.\d\d)/g)].map((found) => Number(found[1]!.replaceAll(',', '')));
      // Two prices are the old one and the one now; a range has a dash and cannot be used.
      if (!amounts.length || amounts.length > 2 || /–|-/.test(plain(price))) continue;
      const struck = price.includes('<del');
      const name = plain(title[2]!);
      listings.push({ title: name, price: amounts[0]!, promo: struck ? amounts[1] : undefined, url: title[1]!, read, rx: /^rx\b/i.test(name) || undefined });
    }
  }
}
save('tgp', listings);
