import type { InkPoint } from '../prescription';

export interface SignaturePadProps {
  strokes: InkPoint[][];
  onStroke: (stroke: InkPoint[]) => void;
}
