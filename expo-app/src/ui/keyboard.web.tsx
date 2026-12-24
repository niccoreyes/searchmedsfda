import type { ReactNode } from 'react';

/** Browsers make room for the keyboard themselves. */
export const KeyboardSpace = ({ children }: { children: ReactNode }) => children;

export const useKeyboardShown = () => false;
