/**
 * How alike two names sound. Dictation spells medicines the way they are said ("amoksisilin", "meth
 * formin"), and the terminology server only finds exact spellings, so this is worked out here.
 */

/** Spelling reduced to sounds, in the way Filipino and English speakers say medicine names. */
export function sounds(text: string): string {
  return text
    .toLowerCase()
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
}

const VOWELS = 'aeiou';
const NEAR: Record<string, number> = {};
for (const [pair, cost] of Object.entries({ ei: 0.2, ou: 0.2, bv: 0.3, pf: 0.3, bp: 0.4, fv: 0.4, dt: 0.4, gk: 0.4, js: 0.5, gj: 0.4, mn: 0.4, lr: 0.5 })) {
  NEAR[pair] = cost;
  NEAR[pair[1]! + pair[0]!] = cost;
}
const swap = (a: string, b: string) => (a === b ? 0 : (NEAR[a + b] ?? (VOWELS.includes(a) ? (VOWELS.includes(b) ? 0.4 : 1.2) : 1)));
const drop = (letter: string) => (letter === 'h' ? 0.2 : VOWELS.includes(letter) ? 0.4 : 0.8);

/** 0 for the same sounds, about 0.1 for a slip and above 0.35 for something else. Stops early past `limit`. */
export function difference(a: string, b: string, limit = 1): number {
  if (a === b) return 0;
  const size = Math.max(a.length, b.length);
  const most = limit * size;
  if ((Math.abs(a.length - b.length) - 1) * 0.4 > most) return 1;
  let row = [0];
  for (let j = 1; j <= b.length; j++) row.push(row[j - 1]! + drop(b[j - 1]!));
  for (let i = 1; i <= a.length; i++) {
    const next = [row[0]! + drop(a[i - 1]!)];
    let least = next[0]!;
    for (let j = 1; j <= b.length; j++) {
      const cost = Math.min(row[j - 1]! + swap(a[i - 1]!, b[j - 1]!), row[j]! + drop(a[i - 1]!), next[j - 1]! + drop(b[j - 1]!));
      next.push(cost);
      if (cost < least) least = cost;
    }
    if (least > most) return 1;
    row = next;
  }
  // People and microphones rarely get the first sound wrong.
  return (row[b.length]! + (swap(a[0] ?? 'a', b[0] ?? 'a') >= 1 ? 0.6 : 0)) / size;
}

/** Groups of consonants that can stand for one another, counted. */
const GROUPS = ['bpfv', 'td', 'kgjs', 'mn', 'lr'];
export const tallyOf = (sound: string): number[] => {
  const tally = GROUPS.map(() => 0);
  for (const letter of sound) {
    const group = GROUPS.findIndex((letters) => letters.includes(letter));
    if (group >= 0) tally[group]!++;
  }
  return tally;
};

/** A quick look that rules most names out: every consonant too many or too few costs at least 0.8. */
export function farApart(a: number[], b: number[], most: number): boolean {
  let more = 0;
  let less = 0;
  for (let i = 0; i < a.length; i++) {
    const by = a[i]! - b[i]!;
    if (by > 0) more += by;
    else less -= by;
  }
  return Math.max(more, less) * 0.8 > most;
}
