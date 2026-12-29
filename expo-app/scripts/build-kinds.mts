/**
 * Packs `item-kinds/` for the app into `src/kinds.generated.ts`: words that only devices have, products with a device's
 * number that are used like a medicine, and the brands of vaccines with their codes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, 'item-kinds', file), 'utf8').trimEnd().split('\n').slice(1).map((line) => line.split('\t'));
/** As `wordsOf` in src/kinds.ts has them: without the s of a plural. */
const bare = (text: string) => text.split(' ').map((word) => (word.length > 3 ? word.replace(/s$/, '') : word)).join(' ');
const words = [...new Set([...read('device-words.tsv'), ...read('everyday-devices.tsv')].map(([word]) => bare(word!)))].sort();
const products = read('used-as-medicines.tsv').map(([reg]) => reg!);
const brands = read('vaccine-brands.tsv').map(([brand, code = '']) => `${brand}:${code}`);
for (const list of [words, products, brands]) if (new Set(list).size !== list.length || list.some((one) => /['\\\n]/.test(one))) throw new Error('Twice, or with a sign that cannot stand here.');
writeFileSync(
  join(root, 'src/kinds.generated.ts'),
  `/** Made by scripts/build-kinds.mts from item-kinds/. */\nexport const DEVICE_WORDS = '${words.join('|')}';\nexport const USED_AS_MEDICINES = '${products.join(' ')}';\nexport const VACCINE_BRANDS = '${brands.join('|')}';\n`,
);
console.log(`What a line is: ${words.length} words of devices, ${products.length} products used as medicines, ${brands.length} brands of vaccines`);
