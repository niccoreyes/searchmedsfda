import { useEffect, useRef, useState } from 'react';

import { finish, readMedicine, readSig, write, type Medicine, type Reading } from './sig';
import { askServer } from './terminology';

/** How long typing has to rest before the server is asked. */
const REST = 350;

interface Result {
  sig: string;
  parts: Awaited<ReturnType<typeof readSig>>;
  endings: { label: string; text: string }[];
}

interface SigReading extends Reading {
  endings: Result['endings'];
  pick: (typed: string, label: string) => void;
}

/**
 * What the sig says in full words, once typing rests. `undefined` until the server has answered, and
 * for good when it cannot: the doctor then sees nothing and writes on, and the reason is in the log.
 */
export function useSigReading(sig: string, generic: string, form: string, active: boolean): SigReading | undefined {
  const [result, setResult] = useState<Result>();
  const [picked, setPicked] = useState<{ sig: string; labels: Record<string, string> }>({ sig: '', labels: {} });
  const medicine = useRef<{ about: string; value: Medicine }>(undefined);

  useEffect(() => {
    if (!active || sig.trim().length < 2) return;
    const stopped = new AbortController();
    const ask = askServer(stopped.signal);
    const timer = setTimeout(async () => {
      try {
        const about = `${generic}\n${form}`;
        if (medicine.current?.about !== about) medicine.current = { about, value: await readMedicine(ask, generic, form) };
        const parts = await readSig(ask, sig, medicine.current.value);
        if (stopped.signal.aborted) return;
        setResult({ sig, parts, endings: [] });
        const endings = await finish(ask, sig, parts);
        if (!stopped.signal.aborted && endings.length) setResult({ sig, parts, endings });
      } catch (error) {
        // The sig itself is left out of the log.
        if (!stopped.signal.aborted) console.warn(`${new Date().toISOString()} Sig suggestions: ${error instanceof Error ? error.message : 'failed'}`);
      }
    }, REST);
    return () => {
      clearTimeout(timer);
      stopped.abort();
    };
  }, [sig, generic, form, active]);

  if (!active || result?.sig !== sig) return undefined;
  const labels = picked.sig === sig ? picked.labels : {};
  return {
    ...write(result.parts, sig, labels),
    endings: result.endings,
    pick: (typed, label) => setPicked({ sig, labels: { ...labels, [typed]: label } }),
  };
}
