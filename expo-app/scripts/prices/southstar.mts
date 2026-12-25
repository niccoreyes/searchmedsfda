/**
 * South Star Drug: its shop's product feed. The site asks a plain program to prove it is a browser, so
 * each page of https://southstardrug.com.ph/products.json?limit=250&page=N is opened in a browser and
 * saved as page-N.json in the cache folder; only the fields read here are needed.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { day, folder, plain, save, type Listing } from './common.mts';

interface Product {
  title: string;
  handle: string;
  vendor: string;
  tags: string[];
  body?: string;
  body_html?: string;
  variants: { title: string; price: string; compare_at_price: string | null }[];
}

const dir = folder('southstar');
const listings: Listing[] = [];
for (let at = 1; existsSync(join(dir, `page-${at}.json`)); at++) {
  const file = join(dir, `page-${at}.json`);
  const data = JSON.parse(readFileSync(file, 'utf8')) as Product[] | { products: Product[] };
  for (const product of Array.isArray(data) ? data : data.products) {
    const [variant, ...others] = product.variants;
    if (!variant || others.length) continue;
    const price = Number(variant.price);
    const before = Number(variant.compare_at_price ?? 0);
    listings.push({
      title: plain(product.title),
      price: before > price ? before : price,
      promo: before > price ? price : undefined,
      url: `https://southstardrug.com.ph/products/${product.handle}`,
      read: day(file),
      text: plain(product.body ?? product.body_html ?? '').slice(0, 700),
      vendor: product.vendor,
      rx: /^rx\b/i.test(product.title) || product.tags.some((tag) => /^(rx|prescription|required prescription)/i.test(tag)) || undefined,
    });
  }
}
if (!listings.length) throw new Error(`No pages in ${dir}`);
save('southstar', listings);
