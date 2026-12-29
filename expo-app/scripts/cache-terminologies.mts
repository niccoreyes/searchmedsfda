/** Build the repository's offline indexes from the original NLM and CDC downloads. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { strFromU8, unzipSync } from 'fflate';

import { wordsOf } from '../src/terminology/ingredients.ts';

const [archiveFile, checksum, cvxFile] = process.argv.slice(2);
const [, month, day, year] = /^RxNorm_full_prescribe_(\d{2})(\d{2})(\d{4})\.zip$/.exec(basename(archiveFile ?? '')) ?? [];
if (!archiveFile || !month || !day || !year || !checksum || !/^[a-f0-9]{32}$/i.test(checksum) || !cvxFile) {
  throw new Error('Usage: node scripts/cache-terminologies.mts RxNorm_full_prescribe_MMDDYYYY.zip NLM_MD5 CVX.txt');
}

const hash = (algorithm: string, data: Buffer) => createHash(algorithm).update(data).digest('hex');
const archive = readFileSync(archiveFile);
if (hash('md5', archive) !== checksum.toLowerCase()) throw new Error('RxNorm ZIP does not match the checksum published by NLM.');
const entries = unzipSync(archive, { filter: ({ name }) => /(?:^|\/)RXN(?:CONSO|REL)\.RRF$/.test(name) });
function rrf(file: string): string[] {
  const selected = Object.entries(entries).filter(([name]) => basename(name) === file);
  if (selected.length !== 1) throw new Error(`Expected one ${file} in the RxNorm archive.`);
  return strFromU8(selected[0]![1]).trimEnd().split(/\r?\n/);
}

type Atom = { type: 'IN' | 'PIN' | 'MIN'; display: string };
const atoms = new Map<string, Atom>();
for (const line of rrf('RXNCONSO.RRF')) {
  const [id, language, , , , , , , , , , source, type, , display, , status] = line.split('|');
  if (language !== 'ENG' || source !== 'RXNORM' || status !== 'N' || (type !== 'IN' && type !== 'PIN' && type !== 'MIN') || !id || !display) continue;
  const previous = atoms.get(id);
  if (previous && (previous.display !== display || previous.type !== type)) throw new Error(`Conflicting RxNorm names for ${id}.`);
  atoms.set(id, { type, display });
}

const bases = new Map<string, Set<string>>();
const members = new Map<string, Set<string>>();
for (const line of rrf('RXNREL.RRF')) {
  // The second CUI has this relationship to the first CUI.
  const [target, , targetType, , id, , sourceType, relationship, , , source, , , , status] = line.split('|');
  if (source !== 'RXNORM' || (status && status !== 'N') || targetType !== 'CUI' || sourceType !== 'CUI' || !target || !id) continue;
  const type = atoms.get(id)?.type;
  const links = relationship === 'form_of' && type === 'PIN' && atoms.get(target)?.type === 'IN' ? bases :
    relationship === 'has_part' && type === 'MIN' ? members : undefined;
  if (!links) continue;
  const related = links.get(id) ?? new Set<string>();
  related.add(target);
  links.set(id, related);
}

const names = new Map<string, string>();
function name(display: string, target: string) {
  const key = wordsOf(display);
  const known = names.get(key);
  names.set(key, known === undefined || known === target ? target : '');
}
const concepts: Record<string, string> = {};
const combinations: Record<string, string[]> = {};
for (const [id, { type, display }] of atoms) {
  if (type !== 'IN') continue;
  name(display, `=${id}`);
  concepts[id] = display;
}
const baseOf = (id: string) => {
  if (atoms.get(id)?.type === 'IN') return id;
  const base = bases.get(id);
  return base?.size === 1 ? [...base][0] : undefined;
};
for (const [id, { type, display }] of atoms) {
  if (type === 'PIN') {
    const base = baseOf(id);
    if (base) name(display, `>${base}`);
  }
  if (type === 'MIN') {
    const parts = [...new Set([...(members.get(id) ?? [])].map(baseOf))];
    if (parts.length < 2 || parts.some((part) => !part)) continue;
    combinations[id] = (parts as string[]).sort();
    concepts[id] = display;
    name(display, `=${id}`);
  }
}
if (!Object.keys(concepts).length || !Object.keys(combinations).length || !bases.size) throw new Error('RxNorm archive is missing its ingredient content.');

const cvx = readFileSync(cvxFile);
const vaccines: Record<string, { display: string; status: string; nonvaccine: boolean }> = {};
let cvxDate = '';
for (const line of cvx.toString('utf8').trim().split(/\r?\n/)) {
  const [code, display, fullName, , status, nonvaccine, date, ...extra] = line.split('|').map((value) => value.trim());
  if (!code || !/^\d{2,3}$/.test(code) || !display || !fullName || !status || !['True', 'False'].includes(nonvaccine ?? '') || !date || !/^\d{4}\/\d{2}\/\d{2}$/.test(date) || extra.length || vaccines[code]) {
    throw new Error(`Invalid or duplicate CDC CVX row for ${code}.`);
  }
  vaccines[code] = { display, status, nonvaccine: nonvaccine === 'True' };
  if (date > cvxDate) cvxDate = date;
}
if (Object.keys(vaccines).length < 200) throw new Error('CDC CVX download is incomplete.');

const root = join(import.meta.dirname, '../terminology');
const save = (file: string, content: unknown) => writeFileSync(join(root, file), `${JSON.stringify(content, null, 1)}\n`);
const rxnormDate = new Date(`${year}-${month}-${day}T00:00:00Z`);
const rxnormMonth = rxnormDate.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
const version = `${day}-${rxnormMonth}-${year}`;
save('rxnorm-release.json', {
  version,
  source: `https://download.nlm.nih.gov/rxnorm/${basename(archiveFile)}`,
  sha256: hash('sha256', archive),
  concepts,
  combinations,
  names: Object.fromEntries([...names].sort(([a], [b]) => (a < b ? -1 : 1))),
});
save('cvx.json', {
  version: cvxDate.replaceAll('/', '-'),
  source: 'https://www2.cdc.gov/vaccines/iis/iisstandards/downloads/CVX.txt',
  sha256: hash('sha256', cvx),
  vaccines,
});
console.log(`Cached RxNorm ${version} (${Object.keys(concepts).length} ingredient and combination concepts) and CDC CVX (${Object.keys(vaccines).length} codes).`);
