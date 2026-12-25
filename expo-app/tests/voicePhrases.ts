/** Reads `data/voice-phrases*.txt` and compares what was meant with what was made of it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ingredientsOf, type HeardMedicine, type HeardSpeech } from '../src/voice/ear';
import { listedStrength, strengthKey } from '../src/voice/strength';

export interface Phrase {
  said: string;
  meant: Meant[];
  left: string;
}
interface Meant {
  name: string;
  brand: string;
  ask: 'must' | 'may' | 'no';
  strength: string;
  quantity: string;
  sig: string;
}

export const phrases = (file: string): Phrase[] =>
  readFileSync(join(__dirname, 'data', file), 'utf8')
    .split('\n')
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [said = '', rest = ''] = line.split(' => ');
      const [medicines = '', left = ''] = rest.split(/(?:^|\s)! /);
      return { said: said.replaceAll('\\n', '\n'), left, meant: medicines.split(' ; ').filter(Boolean).map(meantBy) };
    });

function meantBy(text: string): Meant {
  const [, names = '', strength = '', quantity = '', sig = ''] = /^(.*?)(?: @(.*?))?(?: #(\d+))?(?: : (.*))?$/.exec(text)!;
  const plain = names.replace(/[?~]/g, '');
  const [brand, generic] = plain.includes('=') ? plain.split('=') : ['', plain];
  return { name: generic!, brand: brand!, ask: names.includes('?') ? 'must' : names.includes('~') ? 'may' : 'no', strength, quantity, sig };
}

const key = (strength: string) => strengthKey(listedStrength(strength));
const parts = (generic: string) => ingredientsOf(generic).sort().join('+');
const isSettled = (meant: Meant, { asks, generic, brand }: HeardMedicine) =>
  asks !== 'name' && parts(generic) === meant.name.split('+').sort().join('+') && brand.toLowerCase().startsWith(meant.brand.toLowerCase());
const isAsked = (meant: Meant, { asks, options, heard }: HeardMedicine) =>
  asks === 'name' && [heard, ...options.map((option) => option.name)].some((name) => name.toLowerCase() === (meant.brand || meant.name.split('+')[0]!).toLowerCase());

function trouble(meant: Meant, medicine: HeardMedicine): string {
  const { asks, strength, quantity, sig } = medicine;
  if (!(meant.ask !== 'must' && isSettled(meant, medicine)) && !(meant.ask !== 'no' && isAsked(meant, medicine))) return 'name';
  if (meant.strength === '?' ? asks !== 'strength' : meant.strength && (asks === 'strength' || key(strength) !== key(meant.strength))) return 'strength';
  if (meant.quantity !== quantity) return 'quantity';
  return sig.toLowerCase().includes(meant.sig) ? '' : 'sig';
}

/** What is wrong with it, or nothing. */
export function mistake({ meant, left }: Phrase, { medicines, left: rest }: HeardSpeech): string {
  const unused = JSON.stringify(rest);
  if (medicines.length !== meant.length) return 'count';
  return meant.map((one, i) => trouble(one, medicines[i]!)).find(Boolean) ?? (unused.includes(left) ? '' : 'left');
}

/** Medicines taken for something else without a question: the worst that can happen. */
export const wronglySettled = ({ meant }: Phrase, { medicines }: HeardSpeech) =>
  medicines.filter((medicine) => medicine.asks !== 'name' && !meant.some((one) => isSettled(one, medicine)));
