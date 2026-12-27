import type { ReactNode } from 'react';

import type { IconName } from './icons';

export interface SheetProps {
  visible: boolean;
  title: string;
  /** Says what the sheet is about, before its title. */
  icon?: IconName;
  /** Called by the close button, Escape, Android's Back button, a swipe down and a press outside. */
  onClose: () => void;
  /** Without it the sheet has only a Close button; with it, Cancel and this one. */
  done?: { title: string; onPress: () => void; disabled?: boolean };
  /** Fills the screen and cannot be dragged away or closed by a press outside, for drawing. */
  full?: boolean;
  /** Stays in view below the content, for the main action of a long sheet. */
  footer?: ReactNode;
  /** What is shown now, in a sheet that goes from one thing to the next. Each starts at its top. */
  part?: string | number;
  children: ReactNode;
}
