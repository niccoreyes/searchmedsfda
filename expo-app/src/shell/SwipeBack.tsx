import type { ReactNode } from 'react';

/** Browsers and Android have their own way back. */
export const SwipeBack = ({ children }: { onBack: () => void; shown: boolean; children: ReactNode }) => children;
