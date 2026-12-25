export interface Result {
  words: string;
  /** The speech service will not change it any more, or so it says. */
  final: boolean;
}

/** A new session that hears the words of the one before within this time is repeating them. */
const REPLAY = 2500;

const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}%./]+/gu, ' ').trim();
const goesOn = (words: string, from: string) => plain(words).startsWith(plain(from));

/**
 * What has been said, in phrases. Speech services repeat themselves: a phrase comes twice, a longer
 * one takes in those before it, or a new session starts with the last words of the old one. So the
 * phrases of a session are worked out again from all its results each time, never added one by one.
 */
export class Transcript {
  /** Phrases of earlier sessions, which stay as they are. */
  private before: string[] = [];
  private now: string[] = [];
  private seen = 0;
  private skip = 0;
  private began = 0;
  private replays: boolean | undefined;
  /** Words still being worked out. */
  live = '';

  get said() {
    return [...this.before, ...this.now].join('\n');
  }

  /** A new session, whose results count from the start again. */
  begin(at = Date.now()) {
    this.settle();
    this.seen = this.skip = 0;
    this.began = at;
    this.replays = undefined;
  }

  /** Takes all results of the session so far. Returns whether there was anything new in them. */
  hear(results: Result[], at = Date.now()): boolean {
    const earlier = `${this.said} ${this.live}`;
    this.seen = results.length;
    const phrases: Result[] = [];
    for (const { words, final } of results.slice(this.skip)) if (plain(words)) join(phrases, { words: words.trim().replace(/\s+/g, ' '), final });
    if (phrases.length) this.replays ??= this.skip === 0 && at - this.began < REPLAY;
    if (this.replays) this.dropRepeated(phrases);
    const open = phrases.findIndex(({ final }) => !final);
    const settled = open < 0 ? phrases : phrases.slice(0, open);
    this.now = settled.map(({ words }) => words);
    this.live = phrases.slice(settled.length).map(({ words }) => words).join(' ');
    return plain(`${this.said} ${this.live}`) !== plain(earlier);
  }

  /** Nothing more comes: what was still being worked out counts as said. */
  settle() {
    this.before.push(...this.now, ...(this.live ? [this.live] : []));
    this.now = [];
    this.live = '';
    this.skip = this.seen;
  }

  type(words: string) {
    this.settle();
    this.before.push(words);
  }

  private dropRepeated(phrases: Result[]) {
    for (let first = phrases[0]; first; first = phrases[0]) {
      const last = [6, 5, 4, 3, 2, 1].filter((n) => n <= this.before.length).map((n) => this.before.slice(-n).join(' '));
      if (last.some((said) => goesOn(said, first!.words))) {
        phrases.shift();
        continue;
      }
      const said = last.find((said) => goesOn(first!.words, said));
      if (said) first.words = rest(first.words, said);
      return;
    }
  }
}

/** What `words` says after `from`, or all of it when they part within a word. */
function rest(words: string, from: string): string {
  const all = words.split(' ');
  for (let i = 1; i <= all.length; i++) if (plain(all.slice(0, i).join(' ')) === plain(from)) return all.slice(i).join(' ');
  return words;
}

/** Adds a result, unless it says the last phrases again. When it goes on from them, it takes their place. */
function join(phrases: Result[], next: Result) {
  const last = phrases.at(-1);
  if (last && goesOn(last.words, next.words)) {
    last.final ||= next.final;
    return;
  }
  for (let from = 0; from < phrases.length; from++) {
    const said = phrases.slice(from).map(({ words }) => words).join(' ');
    if (!goesOn(next.words, said)) continue;
    if (plain(next.words) === plain(said)) return;
    const more = rest(next.words, said);
    // Several phrases stay apart, because a pause can mean a new medicine.
    if (from < phrases.length - 1 && more !== next.words && phrases.slice(from).every(({ final }) => final)) phrases.push({ words: more, final: next.final });
    else phrases.splice(from, phrases.length, next);
    return;
  }
  phrases.push(next);
}
