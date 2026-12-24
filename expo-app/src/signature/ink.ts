import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '../prescription';

/** Turns a position on the pad into a rounded point of the saved drawing. */
export function toPoint(x: number, y: number, width: number, height: number): string {
  const clamp = (value: number, max: number) => Math.round(Math.min(Math.max(value, 0), max) * 10) / 10;
  return `${clamp((x / width) * SIGNATURE_WIDTH, SIGNATURE_WIDTH)} ${clamp((y / height) * SIGNATURE_HEIGHT, SIGNATURE_HEIGHT)}`;
}

/** A tap leaves a dot, because a round-capped line back to its start is still drawn. */
export const startStroke = (point: string) => `M${point}L${point}`;
export const extendStroke = (point: string) => `L${point}`;
