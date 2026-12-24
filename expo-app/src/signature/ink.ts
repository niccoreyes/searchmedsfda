import type { InkPoint, Signature } from '../prescription';

/**
 * Turns the points of a signature into smooth, pen-like lines. The result is an outline, not a
 * picture, so it is sharp on any screen and at any print size.
 */
export type Drawing = Omit<Extract<Signature, { kind: 'strokes' }>, 'kind'>;

/** Radius of the pen, and the size in page pixels at which a finished signature is printed. */
const PEN = { min: 0.75, max: 2 };
const PRINTED = { width: 340, height: 178 };
/** Width plus height on screen; anything less is a stray touch. */
const MIN_INK = 40;
/** Points closer together than this only add jitter. */
const MIN_DISTANCE = 2;
/** Room kept free around a drawing that is moved to another pad. */
const EDGE = 6;

/** Adds a point where the pen is, kept inside the pad. Points too close to the last are left out. */
export function addPoint(stroke: InkPoint[], x: number, y: number, ms: number, pad: { width: number; height: number }): InkPoint[] {
  const inside = (value: number, size: number) => Math.round(Math.min(Math.max(value, 0), size) * 10) / 10;
  const point: InkPoint = [inside(x, pad.width), inside(y, pad.height), Math.round(ms)];
  const last = stroke[stroke.length - 1];
  return last && Math.hypot(point[0] - last[0], point[1] - last[1]) < MIN_DISTANCE ? stroke : [...stroke, point];
}

/** A drawing in progress. `shrunk` says how much smaller it is shown than it was drawn. */
export type Sketch = Drawing & { shrunk: number };

/**
 * Moves the drawing to a pad of another size, for when the phone is turned. It gets smaller only if
 * it would not fit, and its own size again once it does.
 */
export function fitSketch(sketch: Sketch, pad: { width: number; height: number }): Sketch {
  if (sketch.width === pad.width && sketch.height === pad.height) return sketch;
  if (!sketch.strokes.length) return { ...pad, strokes: [], shrunk: 1 };
  const ink = pointBounds(sketch.strokes);
  const room = { width: pad.width - 2 * EDGE, height: pad.height - 2 * EDGE };
  const shrunk = Math.min(1, (room.width / ink.width) * sketch.shrunk, (room.height / ink.height) * sketch.shrunk);
  const scale = shrunk / sketch.shrunk;
  // Around the middle of the pad, but never past its edge.
  const place = (start: number, length: number, before: number, after: number) => {
    const wanted = (start - before / 2) * scale + after / 2;
    return Math.max(EDGE, Math.min(wanted, after - EDGE - length * scale)) - start * scale;
  };
  const moveX = place(ink.left, ink.width, sketch.width, pad.width);
  const moveY = place(ink.top, ink.height, sketch.height, pad.height);
  return { ...pad, shrunk, strokes: sketch.strokes.map((stroke) => stroke.map(([x, y, ms]): InkPoint => [x * scale + moveX, y * scale + moveY, ms])) };
}

function pointBounds(strokes: InkPoint[][]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of strokes.flat()) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return left > right ? { left: 0, top: 0, width: 0, height: 0 } : { left, top, width: right - left, height: bottom - top };
}

export function isTooSmall(strokes: InkPoint[][]): boolean {
  const { width, height } = pointBounds(strokes);
  return width + height < MIN_INK;
}

/** How much wider the pen must be drawn so that it has its proper width once printed. */
export function penScale(strokes: InkPoint[][]): number {
  const { width, height } = pointBounds(strokes);
  return Math.max(width / PRINTED.width, height / PRINTED.height) || 1;
}

const mix = (a: number, b: number, share: number) => a + (b - a) * share;

/** Evens out the jitter of a touch screen and keeps the ends in place. */
const smooth = (values: number[]) =>
  values.map((value, i) => (i === 0 || i === values.length - 1 ? value : (values[i - 1]! + 2 * value + values[i + 1]!) / 4));

/** A faster pen leaves a thinner line. */
function radii(points: InkPoint[]): number[] {
  let radius = (PEN.min + PEN.max) / 2;
  const raw = points.map(([x, y, ms], i) => {
    if (i > 0) {
      const [beforeX, beforeY, beforeMs] = points[i - 1]!;
      const speed = Math.hypot(x - beforeX, y - beforeY) / Math.max(1, ms - beforeMs);
      radius = mix(radius, Math.max(PEN.min, PEN.max / (1 + speed)), 0.3);
    }
    return radius;
  });
  return smooth(smooth(raw));
}

interface Dot {
  x: number;
  y: number;
  r: number;
}

/** Points along a smooth curve (Catmull-Rom) through the stroke, `step` apart. */
function curve(points: InkPoint[], pen: number, step: number): Dot[] {
  const xs = smooth(smooth(points.map(([x]) => x)));
  const ys = smooth(smooth(points.map(([, y]) => y)));
  const path = radii(points).map((r, i): Dot => ({ x: xs[i]!, y: ys[i]!, r: r * pen }));
  const at = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  const dots = path.slice(0, 1);
  for (let i = 0; i < path.length - 1; i++) {
    const b = path[i]!;
    const c = path[i + 1]!;
    const a = path[i - 1] ?? b;
    const d = path[i + 2] ?? c;
    const steps = Math.max(1, Math.ceil(Math.hypot(c.x - b.x, c.y - b.y) / step));
    for (let n = 1; n <= steps; n++) {
      const t = n / steps;
      dots.push({ x: at(a.x, b.x, c.x, d.x, t), y: at(a.y, b.y, c.y, d.y, t), r: mix(b.r, c.r, t) });
    }
  }
  return dots;
}

const n = (value: number) => Math.round(value * 100) / 100;

/** A round dot, drawn in the same direction as `link` so that overlaps stay filled. */
const dot = ({ x, y, r }: Dot) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0z`;

/** The piece of line between two dots. */
function link(a: Dot, b: Dot): string {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (length < 0.01) return '';
  const acrossX = -(b.y - a.y) / length;
  const acrossY = (b.x - a.x) / length;
  const corner = (d: Dot, side: number) => `${n(d.x + acrossX * d.r * side)} ${n(d.y + acrossY * d.r * side)}`;
  return `M${corner(a, -1)}L${corner(b, -1)}L${corner(b, 1)}L${corner(a, 1)}z`;
}

const turn = (a: Dot, b: Dot, c: Dot) => {
  const angle = Math.abs(Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x));
  return Math.min(angle, 2 * Math.PI - angle);
};

export interface Outline {
  /** SVG path data, to be filled. */
  path: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The outline of the strokes and the space it takes. `pen` widens the line. */
export function outline(strokes: InkPoint[][], pen = 1): Outline {
  let path = '';
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const stroke of strokes) {
    if (!stroke.length) continue;
    const dots = curve(stroke, pen, 2 * pen);
    dots.forEach((at, i) => {
      left = Math.min(left, at.x - at.r);
      right = Math.max(right, at.x + at.r);
      top = Math.min(top, at.y - at.r);
      bottom = Math.max(bottom, at.y + at.r);
      const before = dots[i - 1];
      const after = dots[i + 1];
      if (before) path += link(before, at);
      // Between nearly straight pieces no gap can be seen.
      if (!before || !after || turn(before, at, after) > 0.1) path += dot(at);
    });
  }
  return left > right ? { path, x: 0, y: 0, width: 0, height: 0 } : { path, x: left, y: top, width: right - left, height: bottom - top };
}

/** A finished signature as it is printed. */
export const signatureOutline = ({ strokes }: Drawing) => outline(strokes, penScale(strokes));
