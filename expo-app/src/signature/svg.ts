import type { InkPoint, Signature } from '../prescription';
import { penScale } from './ink';

type Strokes = Extract<Signature, { kind: 'strokes' }>;

const strokePath = (points: InkPoint[]) =>
  // A single point still leaves a dot, because a round-capped line back to its start is drawn.
  `M${(points.length > 1 ? points : [points[0]!, points[0]!]).map(([x, y]) => `${x} ${y}`).join('L')}`;

/** A picture any viewer can show. The times ride along in `data-ms`, so nothing drawn is lost. */
export function strokesToSvg({ width, height, strokes }: Strokes): string {
  const paths = strokes.map((points) => `<path data-ms="${points.map((p) => p[2]).join(' ')}" d="${strokePath(points)}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><g fill="none" stroke="#000" stroke-width="${Math.round(penScale(strokes) * 275) / 100}" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g></svg>`;
}

/** Reads back what `strokesToSvg` wrote. Any other drawing gives nothing. */
export function svgToStrokes(svg: string): Strokes | null {
  const [, width, height] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [];
  const strokes = [...svg.matchAll(/<path data-ms="([^"]*)" d="M([^"]*)"/g)].map(([, times, path]) => {
    const at = path!.split('L').map((pair) => pair.split(' ').map(Number));
    return times!.split(' ').map((ms, i): InkPoint => [at[i]![0]!, at[i]![1]!, Number(ms)]);
  });
  return width && height && strokes.length ? { kind: 'strokes', width: Number(width), height: Number(height), strokes } : null;
}
