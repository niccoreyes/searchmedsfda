/** Packs ../data/prices.tsv into the price asset the app ships with. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { parseCsv } from '../src/drugs/csv.ts';
import { brandOf, entryIdentity, keyOf } from '../src/market/identify.ts';
import { ownPrice, pricesFor } from '../src/market/prices.ts';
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

/** Chains that sell under their own name what is registered without a brand. The register names them as the seller. */
const HOUSES: [RegExp, string][] = [[/\btgp pharma\b|^the generics pharmacy\b/i, 'tgp'], [/^ritemed\b/i, 'ritemed'], [/^south ?star drug\b/i, 'southstar drug']];
const houses: PricePack['houses'] = {};
const makers = new Map<string, Set<string>>();
/** How often each spelling of a maker is registered for a brand. */
const spelled = new Map<string, Map<string, number>>();
const register = parseCsv(readFileSync(join(root, '../Combined_All_CPR.csv'), 'utf8'));
const head = register.findIndex((row) => row.includes('Registration Number'));
const at = (title: string) => {
  const index = register[head]!.indexOf(title);
  if (index < 0) throw new Error(`Missing column: ${title}`);
  return index;
};
const [reg, generic, brand, strength, form, manufacturer] = ['Registration Number', 'Generic Name', 'Brand Name', 'Dosage Strength', 'Dosage Form', 'Manufacturer'].map(at) as [number, number, number, number, number, number];
const sellers = ['Distributor', 'Importer', 'Trader'].map(at);
for (const row of register.slice(head + 1)) {
  const identity = entryIdentity({ generic: row[generic] ?? '', brand: row[brand] ?? '', strength: row[strength] ?? '', form: row[form] ?? '' });
  const key = identity && keyOf(identity);
  const rows = key && medicines[key];
  if (!rows) continue;
  let name = brandOf(row[brand] ?? '', identity.parts.map((part) => part.name));
  if (!name) {
    name = HOUSES.find(([house]) => sellers.some((seller) => house.test((row[seller] ?? '').trim())))?.[1] ?? '';
    if (name && rows.some((price) => price[1] === name)) houses[row[reg]!.trim()] = name;
  }
  // One company writes its name and names its plants in many ways, but begins alike.
  const maker = /[a-z0-9]{3,}/.exec((row[manufacturer] ?? '').toLowerCase().replace(/^pt\b\.?/, ''))?.[0];
  if (name && maker && rows.some((price) => price[1] === name)) {
    const id = `${key}|${name}`;
    makers.set(id, (makers.get(id) ?? new Set()).add(maker));
    const written = row[manufacturer]!.replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    const spellings = spelled.get(id) ?? new Map<string, number>();
    spelled.set(id, spellings.set(written, (spellings.get(written) ?? 0) + 1));
  }
}
const manyMakers = [...makers].filter(([, of]) => of.size > 1).map(([id]) => id);

/** Without the kind of company, its punctuation and capitals, so that one maker is one row. */
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/ (incorporated|inc|corporation|corp|company|co|limited|ltd|pvt|private|llc|gmbh|s a|sa|ag|phils?|philippines)(?= |$)/g, '').trim();
const written = new Map<string, Map<string, number>>();
for (const spellings of spelled.values()) {
  for (const [name, count] of spellings) {
    const same = written.get(plain(name)) ?? new Map<string, number>();
    written.set(plain(name), same.set(name, (same.get(name) ?? 0) + count));
  }
}
const commonest = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
const maker = Object.fromEntries([...spelled].filter(([id]) => makers.get(id)!.size === 1).map(([id, spellings]) => [id, commonest(written.get(plain(commonest(spellings)))!)]));

const pack: PricePack = { sources, medicines, houses, manyMakers, makers: maker, priced: [] };
const own = register.slice(head + 1).flatMap((row) => {
  const [number, ...entry] = [reg, generic, brand, strength, form].map((column) => (row[column] ?? '').trim());
  const prices = pricesFor(pack, { reg: number!, generic: entry[0]!, brand: entry[1]!, strength: entry[2]!, form: entry[3]! });
  const price = prices && ownPrice(prices);
  return price ? [{ number: number!, kind: ['mL', 'g', ''].indexOf(price.unit) + 1, low: price.low }] : [];
});
own.sort((a, b) => a.low - b.low);
pack.priced = [0, 1, 2, 3].map((kind) => own.filter((one) => one.kind === kind).map(({ number }) => number));

const text = JSON.stringify(pack);
const compressed = gzipSync(text, { level: 9 });
const output = join(root, 'assets/data');
mkdirSync(output, { recursive: true });
writeFileSync(join(output, 'prices.pack'), text);
writeFileSync(join(output, 'prices.packgz'), compressed);
console.log(`${lines.length} prices of ${Object.keys(medicines).length} medicines, ${Object.keys(houses).length} entries of house brands, ${own.length} entries with a price of their own, ${manyMakers.length} of ${makers.size} brands with several makers: ${compressed.length} bytes gzipped`);
