/** Fails when SNOMED CT content is about to be committed. Also run by `tests/noSnomed.test.ts`. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const root = git('rev-parse', '--show-toplevel').trim();
const TAG = /\((qualifier value|finding|disorder|procedure|body structure|substance|clinical drug|medicinal product( form)?|observable entity|dose form)\)/g;

export function snomedIn(name: string, text: string): string | undefined {
  if (/(^|\/)snomed-local\/|(^|\/)snomed[^/]*\.(tsv|csv|json|gz|txt)$|sct2_|der2_/i.test(name)) return `${name} is a SNOMED CT file.`;
  // A few names in a test or a question are no list. Column names of relationship tables are.
  if ((text.match(TAG)?.length ?? 0) > 5 || /sourceId\tdestinationId|snomed_code|conceptId\t|^code\t(parent|attribute\tvalue)$/m.test(text)) return `${name} lists SNOMED CT concepts.`;
  return undefined;
}

export const tracked = () =>
  git('-C', root, 'ls-files', '-z').split('\0').filter(Boolean).flatMap((name) => {
    if (!/\.(tsv|csv|json|txt|ts|mts|tsx|js|md)$/.test(name) && !/snomed|sct2_|der2_/i.test(name)) return [];
    if (/check-snomed\.mts$|noSnomed\.test\.ts$/.test(name)) return [];
    let text = '';
    try { text = readFileSync(join(root, name), 'utf8'); } catch { /* deleted but still tracked */ }
    return snomedIn(name, text) ?? [];
  });

if (process.argv[1]?.endsWith('check-snomed.mts')) {
  const found = tracked();
  if (found.length) { console.error(`${found.join('\n')}\nSNOMED CT content must stay out of this public repository.`); process.exit(1); }
}
