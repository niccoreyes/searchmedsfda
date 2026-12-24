import type { ReactNode } from 'react';

export interface SheetProps {
  visible: boolean;
  title: string;
  /** Called by the close button, Escape, Android's Back button, a swipe down and a press outside. */
  onClose: () => void;
  /** Without it the sheet has only a Close button; with it, Cancel and this one. */
  done?: { title: string; onPress: () => void; disabled?: boolean };
  /** Fills the screen and cannot be dragged away or closed by a press outside, for drawing. */
  full?: boolean;
  children: ReactNode;
}
