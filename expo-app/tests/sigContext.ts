import { readMedicine, readSig, type Part } from '../src/sig/sig';

/** What a shorthand came out as: its meaning, ASK or TYPED. `token` can be "cap#2" for the second one. */
export function outcome(generic: string, form: string, sig: string, token: string): string {
  const [shorthand, nth = '1'] = token.split('#') as [string, string?];
  const inside = (part: Part) => part.typed.replace(/\./g, '').split(/[\s,]+/).filter((word) => word === shorthand).length;
  let left = Number(nth);
  for (const part of readSig(sig, readMedicine(generic, form))) {
    left -= inside(part);
    if (left > 0 || !inside(part)) continue;
    return part.ask ? 'ASK' : (part.options[0]?.writes ?? 'TYPED');
  }
  return 'MISSING';
}
/** "once a day after meals" for "od pc" is right for "od". */
export const agrees = (found: string, wanted: string, expected = wanted === '=' ? 'TYPED' : wanted) => found === expected || (expected === 'TYPED' && found === 'as desired') || (found.includes(expected) && expected !== 'ASK' && expected !== 'TYPED');
