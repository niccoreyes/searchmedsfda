import { useEffect, useRef } from 'react';

import { observable } from './observable';

/** Counts how often the tab that is already open was tapped. The screen on show then goes to its top. */
const taps = observable(0);
export const tappedAgain = () => taps.set(taps.get() + 1);

export function useTappedAgain(toTop: () => void) {
  const count = taps.use((value) => value);
  const seen = useRef(count);
  useEffect(() => {
    if (seen.current === count) return;
    seen.current = count;
    toTop();
  });
}
