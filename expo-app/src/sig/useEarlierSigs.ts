/**
 * The doctor's own sigs from the prescriptions saved on this device. They are read only while saved
 * patients are unlocked, and forgotten when they are locked. Nothing is written.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useForm } from '../form';
import { observable } from '../observable';
import { store } from '../store/store';
import { keyOf, sigsIn, type Named, type Sigs } from './earlier';

let reading: Promise<Sigs> | undefined;
/** Goes up when what was read may be out of date. */
const age = observable(0);
function forget() {
  reading = undefined;
  age.set(age.get() + 1);
}
store.state.subscribe(forget);
store.written.subscribe(forget);
// Another tab may have deleted some meanwhile.
AppState.addEventListener('change', (state) => state === 'active' && forget());

export function useEarlierSigs(item: Named, wanted: boolean): string[] {
  const unlocked = store.state.use((state) => state === 'unlocked');
  const now = age.use((value) => value);
  const [found, setFound] = useState<{ key: string; age: number; sigs: string[] }>();
  // Nothing of a saved patient's reaches the demo.
  const demo = useForm((rx) => rx.demo);
  const key = wanted && unlocked && !demo ? keyOf(item) : undefined;
  useEffect(() => {
    if (!key) return setFound(undefined);
    let left = false;
    const mine = (reading ??= store.requests().then(sigsIn));
    mine.then(
      (all) => !left && setFound({ key, age: now, sigs: all.get(key) ?? [] }),
      (error: unknown) => {
        if (reading === mine) reading = undefined;
        console.warn(`${new Date().toISOString()} Earlier sigs: ${error instanceof Error ? error.message : 'failed'}`);
      },
    );
    return () => void (left = true);
  }, [key, now]);
  // Until they are read again, one that may have been deleted is not shown.
  return key && found?.key === key && found.age === now ? found.sigs : [];
}
