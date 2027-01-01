/**
 * A regular expression from outside, matched against a whole text without going back: the time it takes grows with the
 * length of the text times the size of the pattern, whatever the pattern is. The runtime's own engine gives no such bound.
 */

/** One step: a character that has to pass, a fork to two places, or a jump. */
type Step = { test: (one: string) => boolean } | { fork: [number, number] } | { to: number };
type Node = { test: (one: string) => boolean } | { all: Node[] } | { any: Node[] } | { of: Node; least: number; most: number };

const LONGEST_SOURCE = 100;
const MOST_STEPS = 200;
/** Writing it out costs too, also where a repetition of nothing leaves no step. */
const MOST_WORK = 2_000;

export interface Pattern {
  /** How much one character of a text costs. */
  size: number;
  /** What making it cost. */
  work: number;
  test: (text: string) => boolean;
}

/** Undefined for what cannot be read, or is too large. Back references and look-arounds are not offered. */
export function compile(source: string): Pattern | undefined {
  if (source.length > LONGEST_SOURCE) return undefined;
  let at = 0;
  const bad = new Error('pattern');
  /** One character, as the runtime reads the class or escape. A single character cannot make it go back. */
  const one = (text: string): Node => {
    const made = new RegExp(`^(?:${text})$`);
    return { test: (character) => made.test(character) };
  };
  const either = (): Node => {
    const any: Node[] = [row()];
    while (source[at] === '|') {
      at++;
      any.push(row());
    }
    return any.length === 1 ? any[0]! : { any };
  };
  const row = (): Node => {
    const all: Node[] = [];
    while (at < source.length && source[at] !== '|' && source[at] !== ')') all.push(repeated());
    return { all };
  };
  const repeated = (): Node => {
    let of = atom();
    for (;;) {
      const rest = source.slice(at);
      const counted = /^\{(\d{1,3})(,(\d{0,3}))?\}/.exec(rest);
      let least: number;
      let most: number;
      if (counted) {
        least = Number(counted[1]);
        most = counted[2] === undefined ? least : counted[3] ? Number(counted[3]) : Infinity;
      } else if (rest[0] === '*') [least, most] = [0, Infinity];
      else if (rest[0] === '+') [least, most] = [1, Infinity];
      else if (rest[0] === '?') [least, most] = [0, 1];
      else return of;
      if (most < least) throw bad;
      at += counted ? counted[0].length : 1;
      // Eager or lazy makes no difference to whether the whole text matches.
      if (source[at] === '?') at++;
      of = { of, least, most };
    }
  };
  const atom = (): Node => {
    const sign = source[at]!;
    if (sign === '(') {
      at++;
      if (source[at] === '?') {
        if (source[at + 1] !== ':') throw bad;
        at += 2;
      }
      const inside = either();
      if (source[at++] !== ')') throw bad;
      return inside;
    }
    // The whole text is matched anyway.
    if ((sign === '^' && at === 0) || (sign === '$' && at === source.length - 1)) {
      at++;
      return { all: [] };
    }
    if ('*+?{}^$]'.includes(sign)) throw bad;
    const found = sign === '[' ? /^\[(?:\\.|[^\]\\])*\]/.exec(source.slice(at))?.[0] : sign === '\\' ? /^\\[dDwWsStnr\\^$.|?*+()[\]{}\-/]/.exec(source.slice(at))?.[0] : sign;
    if (!found) throw bad;
    at += found.length;
    return one(found);
  };

  const steps: Step[] = [];
  const push = (step: Step) => {
    if (steps.length >= MOST_STEPS) throw bad;
    return steps.push(step) - 1;
  };
  let work = 0;
  const write = (node: Node): void => {
    if (++work > MOST_WORK) throw bad;
    if ('test' in node) push(node);
    else if ('all' in node) node.all.forEach(write);
    else if ('any' in node) {
      const ends: { to: number }[] = [];
      node.any.forEach((branch, i) => {
        if (i === node.any.length - 1) return write(branch);
        const fork: [number, number] = [steps.length + 1, 0];
        push({ fork });
        write(branch);
        const end = { to: 0 };
        push(end);
        ends.push(end);
        fork[1] = steps.length;
      });
      for (const end of ends) end.to = steps.length;
    } else {
      for (let i = 0; i < node.least; i++) write(node.of);
      if (node.most === Infinity) {
        const fork: [number, number] = [steps.length + 1, 0];
        const start = push({ fork });
        write(node.of);
        push({ to: start });
        fork[1] = steps.length;
      } else {
        for (let i = node.least; i < node.most; i++) {
          const fork: [number, number] = [steps.length + 1, 0];
          push({ fork });
          write(node.of);
          fork[1] = steps.length;
        }
      }
    }
  };
  try {
    const whole = either();
    if (at !== source.length) return undefined;
    write(whole);
  } catch {
    return undefined;
  }

  /** The places that are waiting for a character, from one place on. The end is the place after the last step. */
  const reach = (from: number, seen: Uint8Array, waiting: number[]) => {
    const next = [from];
    while (next.length) {
      const place = next.pop()!;
      if (seen[place]) continue;
      seen[place] = 1;
      const step = steps[place];
      if (!step || 'test' in step) waiting.push(place);
      else if ('fork' in step) next.push(...step.fork);
      else next.push(step.to);
    }
  };
  return {
    size: steps.length + 1,
    work,
    test(text) {
      let waiting: number[] = [];
      reach(0, new Uint8Array(steps.length + 1), waiting);
      for (const character of text) {
        const after: number[] = [];
        const seen = new Uint8Array(steps.length + 1);
        for (const place of waiting) {
          const step = steps[place];
          if (step && 'test' in step && step.test(character)) reach(place + 1, seen, after);
        }
        if (!after.length) return false;
        waiting = after;
      }
      return waiting.includes(steps.length);
    },
  };
}
