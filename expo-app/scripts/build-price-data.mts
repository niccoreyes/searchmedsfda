/** Packs ../data/prices.tsv into the price asset the app ships with. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import type { PricePack, PriceRow } from '../src/market/pricePack.ts';

const root = join(import.meta.dirname, '..');
const sources: PricePack['sources'] = {
  eo104: ['Maximum retail price, EO 104', 'government'],
  eo155: ['Maximum retail price, EO 155', 'government'],
  medexpress: ['MedExpress', 'shop'],
  ritemed: ['RiteMED price list', 'maker'],
  southstar: ['South Star Drug', 'shop'],
  tgp: ['The Generics Pharmacy', 'shop'],
};

const medicines: PricePack['medicines'] = {};
const lines = readFileSync(join(root, 'data/prices.tsv'), 'utf8').split('\n').slice(1).filter(Boolean);
for (const line of lines) {
  const [source = '', ingredients, strength, form, release, volume, brand = '', title = '', pack, size, price, promo, read = '', url = ''] = line.split('\t');
  if (!sources[source] || !(Number(price) > 0) || !/^\d{4}-\d\d-\d\d$/.test(read) || !url.startsWith('https://')) throw new Error(`Bad price row: ${line}`);
  const key = [ingredients, strength, form, release, volume].join('|');
  const row: PriceRow = [source, brand, title.replace(/^rx\s*:?\s*/i, ''), Number(pack), Number(size), Number(price), Number(promo), read];
  (medicines[key] ??= []).push(row);
}

const text = JSON.stringify({ sources, medicines } satisfies PricePack);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'prices.pack'), text);
writeFileSync(join(output, 'prices.packgz'), compressed);
console.log(`${lines.length} prices of ${Object.keys(medicines).length} medicines: ${compressed.length} bytes gzipped`);
