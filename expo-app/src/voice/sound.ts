/**
 * How alike two names sound. Dictation spells medicines the way they are said ("amoksisilin", "meth
 * formin"), and the terminology server only finds exact spellings, so this is worked out here.
 */

/**
 * Spelling reduced to sounds, in the way Filipino and English speakers say medicine names. Each word is
 * read on its own, so that the silent e of "rose a mide" is dropped.
 */
export const sounds = (text: string): string => text.toLowerCase().split(/[\s-]+/).map(wordSounds).join('').replace(/(.)\1+/g, '$1');

const wordSounds = (word: string) =>
  word
    .replace(/[^a-z]/g, '')
    .replace(/^x/, 's')
    .replace(/ph/g, 'f')
    .replace(/th/g, 't')
    .replace(/ch|ck/g, 'k')
    .replace(/qu/g, 'kw')
    .replace(/cc(?=[eiy])|x/g, 'ks')
    .replace(/c(?=[eiy])|z/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/g(?=[eiy])/g, 'j')
    .replace(/[ao]e|ay/g, 'e')
    .replace(/ee|ea|ie|y/g, 'i')
    .replace(/oo|ou/g, 'u')
    .replace(/([aeiou])w/g, '$1')
    .replace(/(.)h/g, '$1')
    .replace(/(.)\1+/g, '$1')
    .replace(/(..)e$/, '$1');

const VOWELS = 'aeiou';
const NEAR: Record<string, number> = {};
for (const [pair, cost] of Object.entries({ ei: 0.2, ou: 0.2, bv: 0.3, pf: 0.3, bp: 0.4, fv: 0.4, dt: 0.4, gk: 0.4, js: 0.5, gj: 0.4, mn: 0.4, lr: 0.5 })) {
  NEAR[pair] = cost;
  NEAR[pair[1]! + pair[0]!] = cost;
}
const swap = (a: string, b: string) => (a === b ? 0 : (NEAR[a + b] ?? (VOWELS.includes(a) ? (VOWELS.includes(b) ? 0.4 : 1.2) : 1)));
const drop = (letter: string) => (letter === 'h' ? 0.2 : VOWELS.includes(letter) ? 0.4 : 0.8);

// The same in tables, since thousands of names are compared for every word.
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
const SWAP = Float64Array.from(LETTERS.flatMap((a) => LETTERS.map((b) => swap(a, b))));
const DROP = Float64Array.from(LETTERS, drop);
export const codesOf = (sound: string) => Uint8Array.from(sound, (letter) => letter.charCodeAt(0) - 97);
const H = LETTERS.indexOf('h');
let above = new Float64Array(128);
let below = new Float64Array(128);

/** 0 for the same sounds, about 0.1 for a slip and above 0.35 for something else. Stops early past `limit`. */
export const difference = (a: string, b: string, limit = 1) => (a === b ? 0 : apart(codesOf(a), codesOf(b), limit));

export function apart(a: Uint8Array, b: Uint8Array, limit: number): number {
  const size = Math.max(a.length, b.length);
  // People and microphones rarely get the first sound wrong, except an h.
  const start = a.length && b.length && a[0] !== H && b[0] !== H && SWAP[a[0]! * 26 + b[0]!]! >= 1 ? 0.6 : 0;
  const most = limit * size - start;
  if ((Math.abs(a.length - b.length) - 1) * 0.4 > most) return 1;
  if (b.length >= above.length) {
    above = new Float64Array(b.length * 2);
    below = new Float64Array(b.length * 2);
  }
  above[0] = 0;
  for (let j = 1; j <= b.length; j++) above[j] = above[j - 1]! + DROP[b[j - 1]!]!;
  for (let i = 1; i <= a.length; i++) {
    const letter = a[i - 1]!;
    const gone = DROP[letter]!;
    let last = above[0]! + gone;
    let least = last;
    below[0] = last;
    for (let j = 1; j <= b.length; j++) {
      const other = b[j - 1]!;
      const swapped = above[j - 1]! + SWAP[letter * 26 + other]!;
      const added = above[j]! + gone;
      last += DROP[other]!;
      if (added < last) last = added;
      if (swapped < last) last = swapped;
      below[j] = last;
      if (last < least) least = last;
    }
    if (least > most) return 1;
    [above, below] = [below, above];
  }
  return (above[b.length]! + start) / size;
}

/** Consonants that can stand for one another, then the vowels, counted. */
const ALIKE = ['bpfv', 'td', 'kgjs', 'mn', 'lr', VOWELS];
export const GROUPS = ALIKE.length;
export const CONSONANTS = GROUPS - 1;
export const tallyOf = (sound: string): number[] => ALIKE.map((letters) => [...sound].filter((letter) => letters.includes(letter)).length);
