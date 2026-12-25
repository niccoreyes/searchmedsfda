/**
 * The drug list as one compact text: a JSON header, then one section per column.
 * Each column is a dictionary of its distinct values plus, for every row, which
 * dictionary entry it uses. Rows keep their source order.
 */

export const COLUMNS = [
  'reg',
  'generic',
  'brand',
  'strength',
  'form',
  'classification',
  'category',
  'manufacturer',
  'expiry',
] as const;
export type Column = (typeof COLUMNS)[number];
export type Drug = Record<Column, string> & {
  /** It is on the GAMOT list in effect. Worked out for what is shown, never stored. */
  gamot?: true;
};

export interface PackHeader {
  format: 1;
  version: string;
  count: number;
}

const SECTION = '\u001e';
/** Row references are written as two printable characters: high * BASE + low. */
const BASE = 90;
const FIRST_CHAR = 0x23;
const MAX_DICTIONARY = (0xd7ff - FIRST_CHAR) * BASE;

/**
 * Keeps spacing as it was, since it decides the sort order. Line feeds separate dictionary
 * entries, so they become tabs, which sort just before them.
 */
const clean = (value: string | undefined) => (value ?? '').replace(/[\n\u001e]/g, '\t').trim();

export function encodePack(version: string, rows: Iterable<Partial<Drug>>): string {
  const dictionaries = COLUMNS.map(() => new Map<string, number>());
  const references: number[][] = COLUMNS.map(() => []);
  let count = 0;
  for (const row of rows) {
    COLUMNS.forEach((column, c) => {
      const value = clean(row[column]);
      const dictionary = dictionaries[c]!;
      let id = dictionary.get(value);
      if (id === undefined) dictionary.set(value, (id = dictionary.size));
      references[c]!.push(id);
    });
    count++;
  }
  const header: PackHeader = { format: 1, version, count };
  const sections = [JSON.stringify(header)];
  COLUMNS.forEach((_, c) => {
    if (dictionaries[c]!.size > MAX_DICTIONARY) throw new Error('Too many distinct values');
    const high: string[] = [];
    const low: string[] = [];
    for (const id of references[c]!) {
      high.push(String.fromCharCode(FIRST_CHAR + Math.floor(id / BASE)));
      low.push(String.fromCharCode(FIRST_CHAR + (id % BASE)));
    }
    sections.push([...dictionaries[c]!.keys()].join('\n'), high.join(''), low.join(''));
  });
  return sections.join(SECTION);
}

const tidy = (value: string) =>
  value.replace(/\s+/g, ' ')
    .replace(/&(amp|gt|lt|quot);/g, (_, name: string) => ({ amp: '&', gt: '>', lt: '<', quot: '"' })[name]!)
    // A few entries begin with a stray mark, as in ": Amlodipine".
    .replace(/^[:;,\]]\s*/, '');

export interface PackColumn {
  values: string[];
  /** Dictionary entries joined by newlines, for whole-column text scans. */
  joined: string;
  ids: Uint32Array;
}

export class Pack {
  readonly header: PackHeader;
  private readonly sections: string[];
  private readonly decoded = new Map<Column, PackColumn>();

  constructor(text: string) {
    this.sections = text.split(SECTION);
    this.header = JSON.parse(this.sections[0]!) as PackHeader;
    if (this.header.format !== 1 || this.sections.length !== 1 + COLUMNS.length * 3) {
      throw new Error('Unrecognised drug list format');
    }
  }

  column(name: Column): PackColumn {
    let column = this.decoded.get(name);
    if (!column) {
      const at = 1 + COLUMNS.indexOf(name) * 3;
      const joined = this.sections[at]!;
      const high = this.sections[at + 1]!;
      const low = this.sections[at + 2]!;
      const { count } = this.header;
      if (high.length !== count || low.length !== count) throw new Error('Damaged drug list');
      const ids = new Uint32Array(count);
      for (let i = 0; i < count; i++) {
        ids[i] = (high.charCodeAt(i) - FIRST_CHAR) * BASE + low.charCodeAt(i) - FIRST_CHAR;
      }
      column = { joined, values: joined.split('\n'), ids };
      this.decoded.set(name, column);
    }
    return column;
  }

  /** The distinct values of a column as they are shown. */
  shown(name: Column): string[] {
    return this.column(name).values.map(tidy);
  }

  row(index: number): Drug {
    const drug = {} as Drug;
    for (const name of COLUMNS) {
      const { values, ids } = this.column(name);
      drug[name] = tidy(values[ids[index]!]!);
    }
    return drug;
  }
}

/** Orders versions such as 2026.12.10.0810. Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(/\D+/).map(Number);
  const right = b.split(/\D+/).map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
