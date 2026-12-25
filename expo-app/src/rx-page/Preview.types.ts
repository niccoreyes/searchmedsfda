import type { Sheet } from '../prescription';

export interface PreviewProps {
  rx: Sheet;
  /** Called with the reason when the page cannot be made, and with nothing once it can. */
  onProblem: (reason?: string) => void;
}
