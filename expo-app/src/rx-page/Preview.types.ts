import type { Prescription } from '../prescription';

export interface PreviewProps {
  rx: Prescription;
  /** Called with the reason when the page cannot be made, and with nothing once it can. */
  onProblem: (reason?: string) => void;
}
