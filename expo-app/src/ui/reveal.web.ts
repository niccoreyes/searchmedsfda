import { useEffect, type ComponentRef, type RefObject } from 'react';
import type { View } from 'react-native';

/** Room under a list for the buttons at the foot of the form. */
const FOOT = 160;

/** Moves a field to the top when the matches that open under it would lie below the edge of the screen. */
export function useReveal(view: RefObject<ComponentRef<typeof View> | null>, open: boolean): void {
  useEffect(() => {
    const element = view.current as unknown as HTMLElement | null;
    if (!open || !element || element.getBoundingClientRect().bottom < innerHeight - FOOT) return;
    element.style.scrollMarginTop = '8px';
    element.scrollIntoView({ block: 'start' });
  }, [view, open]);
}
