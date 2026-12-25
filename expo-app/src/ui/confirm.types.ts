import type { IconName } from './icons';

export interface Question {
  title: string;
  message?: string;
  /** Browsers only; a bin when left out. */
  icon?: IconName;
  /** Says what happens, such as "Delete patient". Never just "OK". */
  confirm: string;
}
