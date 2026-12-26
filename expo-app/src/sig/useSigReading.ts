import { useEffect, useMemo, useRef, useState } from 'react';

import { drugClient } from '../drugs/client';
import { lookUp, type Found } from './lookup';
import { finish, readMedicine, readSig, write, type Medicine, type Part, type Reading } from './sig';

/** How long typing has to rest, so that chips do not come and go with every letter. */
const REST = 350;

interface Result {
  sig: string;
  /** The medicine and form it was read for. */
  about: string;
  /** Changes when a word is read in another way, so that what was picked never moves to another word. */
  key: string;
  parts: Part[];
  endings: { label: string; text: string }[];
}

/** An abbreviation that is only looked up: the doctor picks the meaning, or leaves it. */
export interface LookedUp extends Found {
  at: number;
  /** As typed. */
  typed: string;
}

interface SigReading extends Reading {
  endings: Result['endings'];
  lookups: LookedUp[];
  /** What the doctor picked, to change it. */
  picks: { at: number; typed: string; label: string }[];
  pick: (at: number, label: string | undefined) => void;
}

const failed = (what: string) => (error: unknown) => {
  // The sig itself is left out of the log.
  console.warn(`${new Date().toISOString()} ${what}: ${error instanceof Error ? error.message : 'failed'}`);
  return undefined;
};

/** The dosage forms that a medicine is sold in, for when none was filled in. */
async function soldAs(generic: string): Promise<string[]> {
  const name = generic.toLowerCase().trim();
  await drugClient.ready();
  const { rows } = await drugClient.search(generic, { field: 'generic', perPage: 1000 });
  return [...new Set(rows.filter((drug) => drug.generic.toLowerCase().startsWith(name)).map((drug) => drug.form))];
}

const typedOf = ({ raw, before, after }: Part) => raw.slice(before.length, raw.length - after.length);

/** What the sig says in full words, once typing rests. Nothing that is typed leaves the device. */
export function useSigReading(sig: string, generic: string, form: string, active: boolean): SigReading | undefined {
  const [result, setResult] = useState<Result>();
  const [picked, setPicked] = useState<{ key: string; labels: Record<number, string> }>({ key: '', labels: {} });
  const [found, setFound] = useState<{ key: string; lookups: LookedUp[] }>();
  const medicine = useRef<{ about: string; value: Medicine }>(undefined);

  const about = `${generic}\n${form}`;
  useEffect(() => {
    if (!active || sig.trim().length < 2) return;
    let stale = false;
    const timer = setTimeout(async () => {
      let value = medicine.current?.about === about ? medicine.current.value : undefined;
      if (!value) {
        const ask = !form.trim() && generic.trim().length > 2;
        const forms = ask ? await soldAs(generic).catch(failed('Dosage forms')) : undefined;
        if (stale) return;
        value = readMedicine(generic, form, forms);
        // Asked again with the next change if there was no answer.
        medicine.current = ask && !forms ? undefined : { about, value };
      }
      const parts = readSig(sig, value);
      const key = `${sig}\n${parts.map(({ raw, look, options }) => [raw, look, ...options.map(({ writes }) => writes)].join('\t')).join('\n')}`;
      setResult({ sig, about, key, parts, endings: finish(sig, parts) });
      const lookups = await Promise.all(
        parts.map(async (part, at) => {
          if (!part.look) return [];
          const typed = typedOf(part);
          const meanings = await lookUp(part.typed, part.look, typed === typed.toUpperCase()).catch(failed('Abbreviations'));
          return meanings ? [{ at, typed, ...meanings }] : [];
        }),
      );
      if (!stale) setFound({ key, lookups: lookups.flat() });
    }, REST);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [sig, about, generic, form, active]);

  const labels = picked.key === result?.key ? picked.labels : undefined;
  return useMemo(() => {
    if (!active || result?.sig !== sig || result.about !== about) return undefined;
    const { parts, key } = result;
    return {
      ...write(parts, sig, labels),
      endings: result.endings,
      lookups: found?.key === key ? found.lookups.filter(({ at }) => labels?.[at] === undefined) : [],
      picks: Object.entries(labels ?? {}).map(([at, label]) => ({ at: Number(at), typed: typedOf(parts[Number(at)]!), label })),
      pick: (at, label) => {
        const { [at]: _, ...others } = labels ?? {};
        setPicked({ key, labels: label === undefined ? others : { ...others, [at]: label } });
      },
    };
  }, [active, result, found, sig, about, labels]);
}
