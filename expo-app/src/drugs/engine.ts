import { Pack, type Drug, type PackColumn } from './pack';

export const PAGE_SIZE = 50;

export interface SearchResult {
  total: number;
  rows: Drug[];
}

interface SearchColumn {
  text: string;
  ends: Uint32Array;
  ids: Uint32Array;
}

/**
 * Searches generic and brand names. Each distinct name is scanned once per term,
 * then rows are matched by combining the bits their two names collected.
 */
export class DrugEngine {
  readonly version: string;
  readonly count: number;
  private readonly columns: SearchColumn[];

  constructor(private readonly pack: Pack) {
    this.version = pack.header.version;
    this.count = pack.header.count;
    this.columns = [pack.column('generic'), pack.column('brand')].map(toSearchColumn);
  }

  /** Decodes the display columns ahead of the first result list. */
  warm() {
    if (this.count) this.pack.row(0);
  }

  search(query: string): SearchResult {
    const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
    const matches: number[] = [];
    let total = 0;
    if (terms.length === 0) {
      total = this.count;
      for (let i = 0; i < Math.min(PAGE_SIZE, total); i++) matches.push(i);
    } else {
      // 31 terms fit in one integer mask; longer queries keep the first 31.
      const used = terms.slice(0, 31);
      const wanted = 2 ** used.length - 1;
      const [generic, brand] = this.columns.map((column) => markTerms(column, used));
      const genericIds = this.columns[0]!.ids;
      const brandIds = this.columns[1]!.ids;
      for (let i = 0; i < this.count; i++) {
        if ((generic![genericIds[i]!]! | brand![brandIds[i]!]!) === wanted) {
          if (total < PAGE_SIZE) matches.push(i);
          total++;
        }
      }
    }
    return { total, rows: matches.map((i) => this.pack.row(i)) };
  }
}

function toSearchColumn({ joined, values, ids }: PackColumn): SearchColumn {
  const text = joined.toLowerCase();
  const ends = new Uint32Array(values.length);
  let from = 0;
  for (let i = 0; i < ends.length; i++) {
    const newline = text.indexOf('\n', from);
    ends[i] = newline < 0 ? text.length : newline;
    from = ends[i]! + 1;
  }
  return { text, ends, ids };
}

function markTerms({ text, ends }: SearchColumn, terms: string[]): Int32Array {
  const marks = new Int32Array(ends.length);
  terms.forEach((term, t) => {
    let entry = 0;
    let at = text.indexOf(term);
    while (at >= 0) {
      while (ends[entry]! < at) entry++;
      marks[entry]! |= 1 << t;
      at = text.indexOf(term, ends[entry]!);
    }
  });
  return marks;
}
