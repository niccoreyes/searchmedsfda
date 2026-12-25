import { listOn, type GamotPack } from '../market/pack';
import { Gamot } from '../market/yakap';
import { Ear, type HeardSpeech, type Picks } from '../voice/ear';
import { Pack, type Column, type Drug } from './pack';
import { COLUMN_FLAGS, DEFAULT_OPTIONS, DEVICE, expiryTime, GENERIC, isExpired, OTC, RX, SEARCHED, SUPPLEMENT, VET, type SearchOptions } from './query';

export interface SearchResult {
  /** Matches that pass the filters. */
  total: number;
  /** Matches that the filters leave out. Expired registrations are not counted anywhere. */
  hidden: number;
  page: number;
  pages: number;
  rows: Drug[];
}

const NOT_MEDICINE = VET | SUPPLEMENT | DEVICE;

interface SearchColumn {
  text: string;
  ends: Uint32Array;
  ids: Uint32Array;
}

/**
 * Each distinct value of a column is scanned once per term, then rows are matched by combining
 * the bits their values collected. Filters and sort order are worked out once and kept.
 */
export class DrugEngine {
  readonly version: string;
  private readonly count: number;
  private readonly searched = new Map<Column, SearchColumn>();
  /** Where each distinct value of a column comes in ascending order. */
  private readonly ranks = new Map<Column, { of: Uint32Array; size: number }>();
  private flags: Uint8Array | undefined;
  private expired: { day: number; rows: Uint8Array; listed: number } | undefined;
  private lists: GamotPack | undefined;
  private gamot: { circular: string; list: Gamot; rows?: Uint8Array } | undefined;
  private ordered: { key: string; rows: Uint32Array } | undefined;

  private ear: Ear | undefined;

  constructor(private readonly pack: Pack, private readonly now = Date.now) {
    this.version = pack.header.version;
    this.count = pack.header.count;
  }

  /** How many drugs can be found: those whose registration has not expired. */
  get listed() {
    return this.expiredRows().listed;
  }

  /** Does the one-off work ahead of the first search. */
  warm() {
    if (this.count) this.search('a');
  }

  /** Marks what is on these lists from now on. */
  mark(lists: GamotPack | undefined) {
    this.lists = lists;
    this.gamot = undefined;
  }

  search(query: string, options: Partial<SearchOptions> = {}): SearchResult {
    const asked = { ...DEFAULT_OPTIONS, ...options };
    const { perPage, field } = asked;
    // 31 terms fit in one integer mask; longer queries keep the first 31.
    const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 31);
    const wanted = 2 ** terms.length - 1;
    const columns = terms.length ? (field === 'all' ? SEARCHED : [field]).map((name) => this.searchColumn(name)) : [];
    const marks = columns.map((column) => markTerms(column, terms));
    const required = (asked.onlyRx ? RX : 0) | (asked.onlyOtc ? OTC : 0) | (asked.onlyGeneric ? GENERIC : 0);
    const excluded = (asked.showVet ? 0 : VET) | (asked.showSupplement ? 0 : SUPPLEMENT) | (asked.showDevice ? 0 : DEVICE);
    const flags = this.rowFlags();
    const expired = this.expiredRows().rows;
    const listed = asked.onlyGamot ? this.gamotRows() : undefined;
    const order = asked.sort ? this.order(asked.sort, asked.descending) : undefined;

    let from = (Math.max(1, asked.page) - 1) * perPage;
    for (;;) {
      const matches: number[] = [];
      let total = 0;
      let hidden = 0;
      for (let n = 0; n < this.count; n++) {
        const row = order ? order[n]! : n;
        if (expired[row]) continue;
        if (wanted) {
          let mask = 0;
          for (let c = 0; c < columns.length; c++) mask |= marks[c]![columns[c]!.ids[row]!]!;
          if (mask !== wanted) continue;
        }
        if ((flags[row]! & required) !== required || flags[row]! & excluded || (listed && !listed[row])) {
          hidden++;
          continue;
        }
        if (total >= from && matches.length < perPage) matches.push(row);
        total++;
      }
      const pages = Math.max(1, Math.ceil(total / perPage));
      // A page past the end, for example after the list changed, becomes the last one.
      if (from >= total && from > 0) {
        from = (pages - 1) * perPage;
        continue;
      }
      return { total, hidden, page: from / perPage + 1, pages, rows: matches.map((i) => this.shown(i)) };
    }
  }

  /** Medicines for people whose registration is in force. */
  hear(said: string, picks?: Picks): HeardSpeech {
    if (!this.ear) {
      const flags = this.rowFlags();
      const expired = this.expiredRows().rows;
      const drugs: Drug[] = [];
      for (let i = 0; i < this.count; i++) if (!expired[i] && !(flags[i]! & NOT_MEDICINE)) drugs.push(this.pack.row(i));
      this.ear = new Ear(drugs);
    }
    return this.ear.hear(said, picks);
  }

  private shown(i: number): Drug {
    const drug = this.pack.row(i);
    if (!(this.rowFlags()[i]! & NOT_MEDICINE) && this.gamotToday()?.list.includes(drug)) drug.gamot = true;
    return drug;
  }

  /** Follows the calendar, because one list takes over from another on a given day. */
  private gamotToday() {
    const list = this.lists && listOn(this.lists, this.now());
    if (!list) return undefined;
    if (this.gamot?.circular !== list.circular) this.gamot = { circular: list.circular, list: new Gamot(list) };
    return this.gamot;
  }

  /** Every row on the list, worked out when the filter is first used. Nothing is on a list that is not there. */
  private gamotRows(): Uint8Array {
    const today = this.gamotToday();
    if (!today) return new Uint8Array(this.count);
    if (!today.rows) {
      const flags = this.rowFlags();
      const rows = new Uint8Array(this.count);
      const [generic, brand, strength, form] = (['generic', 'brand', 'strength', 'form'] as const).map((name) => {
        const values = this.pack.shown(name);
        const { ids } = this.pack.column(name);
        return (i: number) => values[ids[i]!]!;
      }) as [(i: number) => string, (i: number) => string, (i: number) => string, (i: number) => string];
      for (let i = 0; i < this.count; i++) {
        if (!(flags[i]! & NOT_MEDICINE)) rows[i] = Number(today.list.includes({ generic: generic(i), brand: brand(i), strength: strength(i), form: form(i) }));
      }
      today.rows = rows;
    }
    return today.rows;
  }

  private searchColumn(name: Column): SearchColumn {
    let column = this.searched.get(name);
    if (!column) {
      const { joined, values, ids } = this.pack.column(name);
      const text = joined.toLowerCase();
      const ends = new Uint32Array(values.length);
      let from = 0;
      for (let i = 0; i < ends.length; i++) {
        const newline = text.indexOf('\n', from);
        ends[i] = newline < 0 ? text.length : newline;
        from = ends[i]! + 1;
      }
      this.searched.set(name, (column = { text, ends, ids }));
    }
    return column;
  }

  private rowFlags(): Uint8Array {
    if (!this.flags) {
      const flags = new Uint8Array(this.count);
      for (const name of Object.keys(COLUMN_FLAGS) as (keyof typeof COLUMN_FLAGS)[]) {
        const { values, ids } = this.pack.column(name);
        const byValue = Uint8Array.from(values, (value) => COLUMN_FLAGS[name](value.toLowerCase()));
        for (let i = 0; i < this.count; i++) flags[i]! |= byValue[ids[i]!]!;
      }
      this.flags = flags;
    }
    return this.flags;
  }

  /** Worked out again when the day changes, because the app can stay open overnight. */
  private expiredRows() {
    const now = this.now();
    const day = new Date(now).setHours(0, 0, 0, 0);
    if (this.expired?.day !== day) {
      const { values, ids } = this.pack.column('expiry');
      const byValue = Uint8Array.from(values, (value) => Number(isExpired(value, now)));
      const rows = new Uint8Array(this.count);
      let listed = 0;
      for (let i = 0; i < this.count; i++) if (!(rows[i] = byValue[ids[i]!]!)) listed++;
      this.expired = { day, rows, listed };
    }
    return this.expired;
  }

  private rank(name: Column) {
    let rank = this.ranks.get(name);
    if (!rank) {
      const { values } = this.pack.column(name);
      // Dates sort by time, not by their spelling; rows without one come first, as blank text does.
      const keys: (string | number)[] =
        name === 'expiry' ? values.map((v) => expiryTime(v) || -Infinity) : values.map((v) => v.toLowerCase());
      const sorted = keys.map((_, i) => i).sort((a, b) => (keys[a]! < keys[b]! ? -1 : keys[a]! > keys[b]! ? 1 : 0));
      const of = new Uint32Array(keys.length);
      let size = 0;
      for (let i = 0; i < sorted.length; i++) {
        if (i && keys[sorted[i]!] !== keys[sorted[i - 1]!]) size++;
        of[sorted[i]!] = size;
      }
      this.ranks.set(name, (rank = { of, size: size + 1 }));
    }
    return rank;
  }

  /** Row numbers in sorted order. A counting sort, so equal rows keep the order of the list. */
  private order(name: Column, descending: boolean): Uint32Array {
    const key = `${name} ${descending}`;
    if (this.ordered?.key !== key) {
      const { of, size } = this.rank(name);
      const { ids } = this.pack.column(name);
      const place = (i: number) => (descending ? size - 1 - of[ids[i]!]! : of[ids[i]!]!);
      const next = new Uint32Array(size + 1);
      for (let i = 0; i < this.count; i++) next[place(i) + 1]!++;
      for (let r = 1; r < size; r++) next[r]! += next[r - 1]!;
      const rows = new Uint32Array(this.count);
      for (let i = 0; i < this.count; i++) rows[next[place(i)]!++] = i;
      this.ordered = { key, rows };
    }
    return this.ordered.rows;
  }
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
