/**
 * Asks the National Library of Medicine for the RxNorm code of each ingredient in the drug list, and keeps the answers in
 * terminology/rxnorm.json. Run by hand after the list changes; answers already there are kept. Only names from the public
 * FDA list are sent. Only names and codes that the Library itself made (source RXNORM) are kept.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv } from '../src/drugs/csv.ts';
import { namesOf } from '../src/terminology/ingredients.ts';

const API = 'https://rxnav.nlm.nih.gov/REST';
const root = join(import.meta.dirname, '..');
const file = join(root, 'terminology/rxnorm.json');
interface Kept {
  version: string;
  /** RXCUI of an ingredient or a combination to its RxNorm name. */
  concepts: Record<string, string>;
  /** RXCUI of a combination to those of its ingredients. */
  combinations: Record<string, string[]>;
  /** A name in the list to its RXCUI: `=` the ingredient itself, `>` a salt or other exact form of it. Empty when there is none. */
  names: Record<string, string>;
}
const kept: Kept = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { version: '', concepts: {}, combinations: {}, names: {} };

let next = 0;
/** The service allows 20 questions a second. */
async function ask(path: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const at = (next = Math.max(next + 56, Date.now()));
    await new Promise((resolve) => setTimeout(resolve, at - Date.now()));
    try {
      const answer = await fetch(API + path, { signal: AbortSignal.timeout(20_000) });
      if (answer.ok) return await answer.json();
      if (attempt > 4) throw new Error(`${answer.status} for ${path}`);
    } catch (error) {
      if (attempt > 4) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
  }
}

const version = (await ask('/version.json')).version as string;
if (kept.version !== version) Object.assign(kept, { version, concepts: {}, combinations: {}, names: {} });
const list = async (tty: string) => new Map<string, string>(((await ask(`/allconcepts.json?tty=${tty}`)).minConceptGroup.minConcept as { rxcui: string; name: string }[]).map((one) => [one.rxcui, one.name]));
const [single, exact, several] = await Promise.all([list('IN'), list('PIN'), list('MIN')]);
const partsOfForm = new Map<string, string[]>();
async function ingredientsOf(rxcui: string): Promise<string[]> {
  let found = partsOfForm.get(rxcui);
  if (!found) {
    const groups = (await ask(`/rxcui/${rxcui}/related.json?tty=IN`)).relatedGroup?.conceptGroup ?? [];
    found = groups.flatMap((group: any) => group.conceptProperties ?? []).map((one: any) => one.rxcui as string).sort();
    partsOfForm.set(rxcui, found!);
  }
  return found!;
}

const names = new Set<string>();
for (const drug of drugsFromCsv(readFileSync(join(root, '../Combined_All_CPR.csv'), 'utf8'))) {
  if (/medical ?device/i.test(drug.classification) || /\bvaccines?\b/i.test(drug.category)) continue;
  namesOf(drug.generic).forEach((name) => names.add(name));
}
// Products that left the list keep their ingredients.
const [head, ...left] = readFileSync(join(root, 'terminology/retired.tsv'), 'utf8').trimEnd().split('\n').map((line) => line.split('\t'));
for (const row of left) namesOf(row[head!.indexOf('generic')]!).forEach((name) => names.add(name));
// What most of the list is made of comes first.
const waiting = [...names].filter((name) => kept.names[name] === undefined);
console.log(`${names.size} names, ${waiting.length} to ask, RxNorm ${version}`);

async function resolve(name: string): Promise<string> {
  const ids: string[] = (await ask(`/rxcui.json?search=2&name=${encodeURIComponent(name)}`)).idGroup?.rxnormId ?? [];
  const usable = ids.filter((id) => single.has(id) || exact.has(id) || several.has(id));
  const ingredient = usable.filter((id) => single.has(id));
  if (ingredient.length === 1) {
    kept.concepts[ingredient[0]!] = single.get(ingredient[0]!)!;
    return `=${ingredient[0]}`;
  }
  // More than one meaning is no meaning.
  if (ingredient.length || usable.length !== 1) return '';
  const id = usable[0]!;
  const parts = await ingredientsOf(id);
  if (!parts.length || parts.some((part) => !single.has(part))) return '';
  parts.forEach((part) => (kept.concepts[part] = single.get(part)!));
  if (several.has(id)) {
    kept.concepts[id] = several.get(id)!;
    kept.combinations[id] = parts;
    return `=${id}`;
  }
  return parts.length === 1 ? `>${parts[0]}` : '';
}
const sorted = <T,>(from: Record<string, T>) => Object.fromEntries(Object.entries(from).sort(([a], [b]) => (a < b ? -1 : 1)));
const save = () => writeFileSync(file, `${JSON.stringify({ version, concepts: sorted(kept.concepts), combinations: sorted(kept.combinations), names: sorted(kept.names) }, null, 1)}\n`);
let done = 0;
await Promise.all(Array.from({ length: 60 }, async () => {
  for (let name = waiting.pop(); name !== undefined; name = waiting.pop()) {
    kept.names[name] = await resolve(name);
    if (++done % 500 === 0) {
      save();
      console.log(done);
    }
  }
}));
// Combinations the Library knows, for lists of ingredients that are written out.
const wanted = new Set(Object.keys(kept.concepts));
const byName = new Map([...single].map(([id, name]) => [name.toLowerCase(), id]));
for (const [id, name] of several) {
  const parts = name.toLowerCase().split(' / ').map((part) => byName.get(part));
  if (parts.length > 1 && parts.every((part) => part && wanted.has(part))) {
    kept.concepts[id] = name;
    kept.combinations[id] = (parts as string[]).sort();
  }
}
for (const name of Object.keys(kept.names)) if (!names.has(name)) delete kept.names[name];
save();
console.log(`${Object.values(kept.names).filter(Boolean).length} of ${names.size} names have a code, ${Object.keys(kept.combinations).length} combinations`);
