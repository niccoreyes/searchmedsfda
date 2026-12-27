import type { ReactNode } from 'react';

/** Browsers make room for the keyboard themselves. */
export const KeyboardSpace = ({ children }: { children: ReactNode }) => children;

export const useKeyboardHeight = () => 0;

/** Browsers say little about the keyboard. On phones it takes about half of the screen. */
export function whenKeyboardIsUp(run: (top: number) => void): void {
  if (!matchMedia('(pointer: fine)').matches) requestAnimationFrame(() => run(innerHeight / 2));
}

/**
 * For a list: dragging it with a finger puts the keyboard away. `keyboardDismissMode` would do so on every movement
 * in browsers, also when a new search goes to the top, and the letters typed next would be lost.
 */
export const DISMISS_ON_DRAG = { onTouchMove: () => (document.activeElement as HTMLElement | null)?.matches('input, textarea') && (document.activeElement as HTMLElement).blur() };
export const PUT_AWAY = {};
