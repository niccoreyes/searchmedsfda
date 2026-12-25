import type { InkPoint } from '../prescription';

export interface PadSize {
  width: number;
  height: number;
}

export interface SignaturePadProps {
  /** Finished strokes, in the pad's own pixels. */
  strokes: InkPoint[][];
  onStart: () => void;
  onStroke: (stroke: InkPoint[]) => void;
  /** Called at first and whenever the pad changes size, as when the phone is turned. */
  onSize: (size: PadSize) => void;
}
