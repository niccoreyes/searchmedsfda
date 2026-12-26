/**
 * Reads the few SNOMED CT relationships that help to tell meanings apart. NOT part of the build, and not used by the app yet.
 * Only for someone who holds a SNOMED CT licence: using the content means agreeing to its terms.
 *   node scripts/extract-snomed.mts --licensed <FHIR server> <version URI>
 * For example the version `http://snomed.info/sct/900000000000207008/version/20260601`. One version is pinned, so that a
 * second run gives the same files. Everything goes into `snomed-local/`, which git ignores: concepts, parents, attributes
 * and SHA256SUMS. The questions are few and go one after another, with a pause.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , licensed, server, version] = process.argv;
if (licensed !== '--licensed' || !server || !version) throw new Error('Read the note at the top of this file first.');
const root = join(import.meta.dirname, '..');
const output = join(root, 'snomed-local');
const PAUSE = Number(process.env.SNOMED_PAUSE_MS ?? 2000);

/** Where each kind of meaning is found. */
const BRANCH: Record<string, string> = { route: '284009009', site: '442083009', frequency: '307430002', timing: '307430002', condition: '362981000', unit: '732935002', form: '736542009', disorder: '64572001', finding: '404684003', medicine: '105590001' };
const ATTRIBUTES = { 'intended site': '736474004', 'administration method': '736472000', 'finding site': '363698007' };

interface Concept { code: string; display: string; designation?: { value: string }[] }
async function ask(ecl: string): Promise<Concept[]> {
  await new Promise((done) => setTimeout(done, PAUSE));
  const query = new URLSearchParams({ url: `${version}?fhir_vs=ecl/${ecl}`, includeDesignations: 'true', count: '200' });
  const response = await fetch(`${server}/ValueSet/$expand?${query}`, { headers: { Accept: 'application/fhir+json' }, signal: AbortSignal.timeout(60_000) });
  // A limit or a refusal ends the run. It is not asked again.
  if (!response.ok) throw new Error(`The server answered ${response.status}.`);
  const { expansion } = (await response.json()) as { expansion?: { total?: number; contains?: Concept[] } };
  if (!expansion || (expansion.total ?? 0) > 200) throw new Error('No complete answer.');
  return expansion.contains ?? [];
}

const wanted = new Map<string, string>();
for (const line of readFileSync(join(root, 'sig-shorthand/senses.tsv'), 'utf8').trimEnd().split('\n').slice(1)) {
  const [, kind, writes] = line.split('\t') as [string, string, string];
  if (BRANCH[kind] && writes !== '=') wanted.set(writes, kind);
}
const plain = (name: string) => name.toLowerCase().replace(/ \([^)]*\)$/, '').replace(/ (structure|route)$/, '');
const concepts = new Map<string, string>();
const rows = { concepts: ['meaning\tkind\tcode\tname\tmapped'], parents: ['code\tparent'], attributes: ['code\tattribute\tvalue'] };
for (const [writes, kind] of [...wanted].sort()) {
  const words = writes.replace(/^(into|in|on|through|by|under|with|at) (the )?/, '');
  // Only a concept with exactly this name. Several or none stay for a person to choose.
  const exact = (await ask(`<<${BRANCH[kind]} {{ term = "${words}" }}`)).filter(({ display, designation = [] }) => [display, ...designation.map(({ value }) => value)].some((name) => plain(name) === words));
  if (exact.length === 1) concepts.set(exact[0]!.code, kind);
  rows.concepts.push([writes, kind, exact.length === 1 ? exact[0]!.code : '', exact.length === 1 ? exact[0]!.display : '', exact.length === 1 ? 'exact name' : `${exact.length} concepts`].join('\t'));
}
for (const code of [...concepts.keys()].sort()) {
  for (const parent of await ask(`>${code}`)) rows.parents.push(`${code}\t${parent.code}`);
  for (const [name, attribute] of Object.entries(ATTRIBUTES)) for (const value of await ask(`${code}.${attribute}`)) rows.attributes.push(`${code}\t${name}\t${value.code}`);
}
mkdirSync(output, { recursive: true });
const sums = Object.entries(rows).map(([name, lines]) => {
  const text = `${[lines[0], ...lines.slice(1).sort()].join('\n')}\n`;
  writeFileSync(join(output, `${name}.tsv`), text);
  return `${createHash('sha256').update(text).digest('hex')}  ${name}.tsv`;
});
writeFileSync(join(output, 'SHA256SUMS'), `${sums.join('\n')}\n`);
writeFileSync(join(output, 'VERSION'), `${version}\n`);
console.log(`${concepts.size} of ${wanted.size} meanings have a concept, ${rows.parents.length - 1} parents, ${rows.attributes.length - 1} attributes`);
