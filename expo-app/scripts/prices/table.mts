/** Writes data/prices.tsv from what was read, keeping only rows that are a medicine of the FDA list. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv } from '../../src/drugs/csv.ts';
import { entryIdentity, identity, keyOf, type Identity } from '../../src/market/identify.ts';
import { cache, type Listing } from './common.mts';
import { known, readListing } from './listing.mts';

export const SOURCES = ['medexpress', 'ritemed', 'southstar', 'tgp'];

const root = join(import.meta.dirname, '../..');
const drugs = drugsFromCsv(readFileSync(join(root, '../Combined_All_CPR.csv'), 'utf8'));
const list = known(drugs);
const registered = new Set(drugs.map(entryIdentity).filter((read) => !!read).map(keyOf));

const rows: string[] = [];
const left: Record<string, string[]> = {};

function row(source: string, medicine: Identity, brand: string, title: string, pack: number | undefined, size: number | undefined, price: number, promo: number | undefined, read: string, url: string) {
  const [names, amounts, form, release, volume] = keyOf(medicine).split('|');
  rows.push([source, names, amounts, form, release, volume, brand, title.replace(/\s+/g, ' '), pack ?? '', size ?? '', price, promo ?? '', read, url].join('\t'));
}

for (const source of SOURCES) {
  const file = join(cache, `${source}.json`);
  if (!existsSync(file)) throw new Error(`Read ${source} first: ${file} is missing`);
  for (const listing of JSON.parse(readFileSync(file, 'utf8')) as Listing[]) {
    const read = listing.price > 0 ? readListing(source, listing, list) : undefined;
    if (read && registered.has(keyOf(read.medicine))) row(source, read.medicine, read.brand, listing.title, read.pack, read.size, listing.price, listing.promo, listing.read, listing.url);
    else (left[source] ??= []).push(`${read ? `not registered ${keyOf(read.medicine)}` : 'unread'}\t${listing.title}`);
  }
}

// The government's ceilings, typed from the orders: ingredients, strength, form, release words, size, price, ...
for (const line of readFileSync(join(root, 'data/mrp.tsv'), 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue;
  const [source = '', names = '', strength = '', form = '', release = '', size = '', price = '', read = '', url = '', title = ''] = line.split('\t');
  const medicine = identity(names.split('+'), strength, form, release);
  if (!medicine) throw new Error(`Cannot read the ceiling: ${line}`);
  row(source, medicine, '', title, 1, size ? Number(size) : undefined, Number(price), undefined, read, url);
}

const sorted = [...new Set(rows)].sort();
const header = ['source', 'ingredients', 'strength', 'form', 'release', 'volume', 'brand', 'title', 'pack', 'size', 'price', 'promo', 'read', 'url'].join('\t');
writeFileSync(join(root, 'data/prices.tsv'), `${header}\n${sorted.join('\n')}\n`);
writeFileSync(join(cache, 'left.json'), JSON.stringify(left, null, 1));
console.log(`${sorted.length} rows`, Object.fromEntries(SOURCES.map((source) => [source, { kept: sorted.filter((r) => r.startsWith(`${source}\t`)).length, left: left[source]?.length ?? 0 }])));
