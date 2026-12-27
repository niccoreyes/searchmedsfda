/** Puts the licence texts together for About > Licences: `src/screens/about/licences.generated.ts`. */
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
/** Lines that were only broken to fit a page are joined again. A list, a heading and an empty line start a new one. */
const flow = (text: string) =>
  text
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .map((part) => part.trim().replace(/[ \t]+/g, ' ').replace(/\n /g, '\n').replace(/\n(?![*•\-(]|\d+[.)])/g, ' '))
    .filter((part) => /[a-z]/i.test(part));
/** Rows of a table become lines, and marks of Markdown go. */
const plain = (markdown: string) =>
  markdown
    .split('\n')
    .filter((line) => !/^\|[-|: ]+\|$/.test(line))
    .map((line) => (line.startsWith('|') ? `${line.split('|').slice(1, -1).map((cell) => cell.trim()).join(' · ')}\n` : line))
    .join('\n')
    .replace(/^#+ /gm, '')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`/g, '');

const texts: [title: string, paragraphs: string[]][] = [
  ['Rx Builder: GNU Affero General Public License', flow(read('../LICENSE'))],
  ['What others made, and MIT, ISC and BSD licences', flow(plain(read('../THIRD-PARTY-NOTICES.md')))],
  ['LOINC', flow(read('labs/LOINC-LICENSE.txt'))],
  ['SPECIALIST NLP Tools', flow(read('sig-shorthand/NLM-TERMS.txt'))],
  ['Font Arimo', flow(read('assets/fonts/LICENSE-arimo.txt'))],
  ['Font Open Sans', flow(read('assets/fonts/LICENSE-open-sans.txt'))],
  ['Font Roboto Condensed', flow(read('assets/fonts/LICENSE-roboto-condensed.txt'))],
  ['SQLCipher', flow(read('licences/sqlcipher.txt'))],
  ['Apache License 2.0', flow(read('licences/apache.txt'))],
  ['Glide', flow(read('licences/glide.txt'))],
  ['GIF decoder of Glide', flow(read('licences/giflib.txt'))],
  ['libwebp', flow(read('licences/libwebp.txt'))],
  ['zstd-jni', flow(read('licences/zstdjni.txt'))],
  ['Zstandard', flow(read('licences/zstd.txt'))],
];
writeFileSync(
  new URL('../src/screens/about/licences.generated.ts', import.meta.url),
  `// Made by scripts/build-licences.mts. Do not edit.\nexport const LICENCES: [title: string, paragraphs: string[]][] = ${JSON.stringify(texts, null, 1)};\n`,
);
console.log(`Licences: ${texts.length}`);
