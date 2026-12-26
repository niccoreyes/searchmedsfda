import { useEffect, useRef, useState } from 'react';

import { drugClient } from '../drugs/client';
import { askServer, type Concept } from '../sig/terminology';
import { useNameCheck } from './nameCheck';
import type { HeardMedicine, HeardSpeech, Pick, Picks } from './ear';

const SUBSTANCE = '105590001';
const LIMIT = 10_000;

/** The concept of each name asked about, `null` when SNOMED CT has none. */
type Checked = Record<string, Concept | null>;

export type SnomedCheck =
  | { state: 'waiting' | 'offline' | 'off' }
  /** `missing` names have no concept, as with some herbal and combined products. */
  | { state: 'checked'; found: string[]; missing: string[] };

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9 -]/g, ' ').replace(/\s+/g, ' ').trim();
const isOf = (concept: Concept, name: string) => concept.names.includes(name);

/** Reads what was said, and has every medicine in it confirmed by SNOMED CT on the terminology server, if the doctor allows that. */
export function useHeard(said: string) {
  const [speech, setSpeech] = useState<HeardSpeech>({ medicines: [], left: '' });
  const [picks, setPicks] = useState<Picks>({});
  const [checked, setChecked] = useState<Checked>({});
  const [offline, setOffline] = useState(false);
  /** Names that SNOMED CT knows as another one, by medicine. */
  const [also, setAlso] = useState<Record<number, string>>({});
  const [trouble, setTrouble] = useState(false);
  const asked = useRef(new Set<string>());
  const allowed = useNameCheck() === 'yes';

  const pick = (id: number, choice: Pick) => setPicks((picks) => ({ ...picks, [id]: { ...picks[id], ...choice } }));

  // Getting the names ready takes a moment, which is better spent before the first one is said.
  useEffect(() => {
    drugClient.hear('').catch(() => {});
  }, []);

  useEffect(() => {
    let stale = false;
    if (!said) return;
    drugClient.ready().then(() => drugClient.hear(said, picks)).then(
      (next) => {
        if (stale) return;
        setSpeech(next);
        setTrouble(false);
      },
      (error) => {
        console.warn('Reading what was said failed.', error);
        if (!stale) setTrouble(true);
      },
    );
    return () => {
      stale = true;
    };
  }, [said, picks]);

  const { medicines } = speech;
  // One question for all new names. A name that was not understood is asked about too, since SNOMED CT
  // knows acetaminophen as paracetamol.
  useEffect(() => {
    if (!allowed) return;
    const wanted = medicines.flatMap(({ options, asks, inexact, heard }) => [...options.flatMap((option) => option.ingredients), ...(asks === 'name' && inexact ? [heard] : [])]).map(plain);
    const fresh = [...new Set(wanted)].filter((name) => name.length > 2 && !asked.current.has(name));
    if (!fresh.length) return;
    fresh.forEach((name) => asked.current.add(name));
    // A slow server must not leave the names waiting.
    const late = new AbortController();
    const timer = setTimeout(() => late.abort(), LIMIT);
    askServer(late.signal)(`<<${SUBSTANCE} {{ term = (${fresh.map((name) => `wild:"${name}"`).join(' ')}) }}`).then(
      (concepts) => {
        setOffline(false);
        setChecked((before) => ({ ...before, ...Object.fromEntries(fresh.map((name) => [name, concepts.find((concept) => isOf(concept, name)) ?? null])) }));
      },
      (error) => {
        // Asked again with the next medicine.
        fresh.forEach((name) => asked.current.delete(name));
        setOffline(true);
        console.warn(`${new Date().toISOString()} Medicine check: ${error instanceof Error ? error.message : 'failed'}`);
      },
    ).finally(() => clearTimeout(timer));
  }, [medicines, allowed]);

  useEffect(() => {
    for (const { id, asks, inexact, heard, options } of medicines) {
      if (asks !== 'name' || picks[id]?.name !== undefined) continue;
      const labels = options.map((option) => option.ingredients.length === 1 && !option.brand && checked[plain(option.ingredients[0]!)]?.label);
      // Two spellings of one substance need no question.
      if (!inexact && options.length > 1 && labels[0] && labels.every((label) => label === labels[0])) pick(id, { name: options[0]!.name });
      const other = inexact && also[id] === undefined && checked[plain(heard)];
      if (!other) continue;
      setAlso((before) => ({ ...before, [id]: '' }));
      const names = [...new Set(other.names.filter((name) => /^[a-z -]+$/.test(name)))];
      drugClient.hear(names.join('\nnext ')).then(({ medicines: known }) => {
        const same = known.find((medicine) => !medicine.inexact && medicine.options[0] && !medicine.options[0].brand)?.options[0];
        if (!same) return;
        setAlso((before) => ({ ...before, [id]: same.name }));
        pick(id, { name: same.name });
      }, () => {});
    }
  }, [medicines, checked, also, picks]);

  const checkOf = ({ options }: HeardMedicine): SnomedCheck | undefined => {
    if (options.length !== 1) return undefined;
    const answers = options[0]!.ingredients.map((name) => ({ name, concept: checked[plain(name)] }));
    if (answers.some(({ concept }) => concept === undefined)) return { state: !allowed ? 'off' : offline ? 'offline' : 'waiting' };
    return {
      state: 'checked',
      found: answers.flatMap(({ concept }) => (concept ? [concept.label] : [])),
      missing: answers.flatMap(({ name, concept }) => (concept ? [] : [name])),
    };
  };
  return { ...speech, pick, checkOf, also, trouble };
}
