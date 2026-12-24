import type { InkPoint } from '../prescription';

/** The pad's own units. Every screen size draws into the same box, so a turned phone keeps the drawing. */
export const PAD = { width: 600, height: 200 };

export interface PadPosition {
  x: number;
  y: number;
  /** Size of the pad on screen. */
  width: number;
  height: number;
}

/** Turns a position on the screen into a point of the drawing, kept inside the pad. */
export function toPoint({ x, y, width, height }: PadPosition, ms: number): InkPoint {
  const fit = (value: number, size: number, max: number) => Math.round(Math.min(Math.max((value / size) * max, 0), max) * 10) / 10;
  return [fit(x, width, PAD.width), fit(y, height, PAD.height), Math.round(ms)];
}
