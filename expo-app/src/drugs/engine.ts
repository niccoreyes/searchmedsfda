import { listOn, type GamotPack } from '../market/pack';
import type { Priced } from '../market/pricePack';
import { Gamot } from '../market/yakap';
import { Ear, type HeardSpeech, type Picks } from '../voice/ear';
import { brandFits, FIT, FITS, genericFits, lettersApart, strengthFit } from './match';
import { Pack, type Column, type Drug } from './pack';
import { COLUMN_FLAGS, DEFAULT_OPTIONS, DEVICE, expiryTime, GENERIC, isExpired, OTC, RX, SEARCHED, SUPPLEMENT, VET, type SearchOptions } from './query';
import { otherNamesOf } from './synonyms';
import { amountsOf, joinUnits, termsOf, wholeNumbers } from './units';

export interface SearchResult {
  /** Matches that pass the filters. */
  total: number;
  /** Matches that the filters leave out. Expired registrations are not counted anywhere. */
  hidden: number;
  page: number;
  pages: number;
  rows: Drug[];
  /** The one product with the name and strength that were typed. Missing when none or several have them. */
  exact?: Drug;
  /** Listed names a letter or two from a word that is not in the list, each with the search it leads to. */
  near?: { name: string; query: string }[];
}

const NOT_MEDICINE = VET | SUPPLEMENT | DEVICE;

interface SearchColumn {
  /** Amounts are joined, so it is not the text to show. */
  text: string;
  ends: Uint32Array;
  ids: Uint32Array;
  /** For names: how well a word fits that is found at each place. */
  fits?: Uint8Array;
}

/** What was found of each term in each distinct value of a column. */
interface Marks {
  /** A bit for each term. */
  found: Int32Array;
  /** For names, one list for each term. */
  fits: Uint8Array[];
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
  /** Products whose own price is known. */
  private prices: Priced = [];
  private priced: Uint8Array | undefined;
  private gamot: { circular: string; list: Gamot; rows?: Uint8Array } | undefined;
  private ordered: { key: string; rows: Uint32Array } | undefined;

  private firstWords: { excluded: number; names: Map<string, number> } | undefined;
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

  /** Marks what is on these lists from now on, and puts products with a known price before their equals. */
  mark(lists: GamotPack | undefined, priced: Priced = []) {
    this.lists = lists;
    this.prices = priced;
    this.priced = undefined;
    if (this.ordered?.key.startsWith('price')) this.ordered = undefined;
    this.gamot = undefined;
  }

  search(query: string, options: Partial<SearchOptions> = {}): SearchResult {
    const asked = { ...DEFAULT_OPTIONS, ...options };
    const { perPage, field } = asked;
    // 31 terms fit in one integer mask; longer queries keep the first 31.
    const terms = termsOf(query).slice(0, 31);
    const wanted = 2 ** terms.length - 1;
    const columns = terms.length ? (field === 'all' ? SEARCHED : [field]).map((name) => this.searchColumn(name)) : [];
    const marks = columns.map((column) => markTerms(column, terms, otherNamesOf(terms)));
    const required = (asked.onlyRx ? RX : 0) | (asked.onlyOtc ? OTC : 0) | (asked.onlyGeneric ? GENERIC : 0);
    const excluded = excludedBy(asked);
    const flags = this.rowFlags();
    const expired = this.expiredRows().rows;
    const listed = asked.onlyGamot ? this.gamotRows() : undefined;
    const best = asked.sort === 'best' && wanted > 0;
    const order = asked.sort === 'price' ? this.priceOrder(asked.descending) : asked.sort ? this.order(asked.sort === 'best' ? 'generic' : asked.sort, asked.sort !== 'best' && asked.descending) : undefined;
    const named = asVitamin(terms);
    const rankOf = best ? this.ranking(named ?? terms, columns, named ? columns.map((column) => markTerms(column, named)) : marks) : undefined;

    // Rows of equal rank keep the order.
    const matches: Matches = { rows: new Uint32Array(this.count), ranks: new Uint8Array(this.count), sizes: new Uint32Array(RANKS) };
    let total = 0;
    let hidden = 0;
    for (let n = 0; n < this.count; n++) {
      const row = order ? order[n]! : n;
      if (expired[row]) continue;
      if (wanted) {
        let mask = 0;
        for (let c = 0; c < columns.length; c++) mask |= marks[c]!.found[columns[c]!.ids[row]!]!;
        if (mask !== wanted) continue;
      }
      if ((flags[row]! & required) !== required || flags[row]! & excluded || (listed && !listed[row])) {
        hidden++;
        continue;
      }
      const rank = rankOf ? rankOf(row) : 0;
      matches.rows[total] = row;
      matches.ranks[total] = rank;
      matches.sizes[rank]!++;
      total++;
    }
    const pages = Math.max(1, Math.ceil(total / perPage));
    // A page past the end, for example after the list changed, becomes the last one.
    const page = Math.min(Math.max(1, asked.page), pages);
    let from = (page - 1) * perPage;
    const rows: number[] = [];
    for (let rank = 0; rank < RANKS && rows.length < perPage; rank++) {
      const size = matches.sizes[rank]!;
      if (from < size) rows.push(...ofRank(matches, rank, total, from, perPage - rows.length));
      from = Math.max(0, from - size);
    }
    const exact = best ? this.exactRow(terms, matches, total) : undefined;
    const near = !total && !hidden && field === 'all' ? this.near(terms, marks, asked) : [];
    return {
      total, hidden, page, pages, rows: rows.map((i) => this.shown(i)),
      ...(exact !== undefined && { exact: this.shown(exact) }),
      ...(near.length > 0 && { near }),
    };
  }

  /** Puts each row in a group: how its name fits, then its strength, then generics before brands, then those with a price. */
  private ranking(terms: string[], columns: SearchColumn[], marks: Marks[]): (row: number) => number {
    const flags = this.rowFlags();
    const priced = this.pricedRows();
    const names = columns.flatMap(({ ids, fits }, c) => (fits ? [{ ids, fits: marks[c]!.fits }] : []));
    const amounts = terms.map(amountsOf);
    const words = terms.flatMap((_, t) => (amounts[t] ? [] : [t]));
    const typed = amounts.flatMap((parts) => parts ?? []);
    const { text, ends, ids } = this.searchColumn('strength');
    const strengths = new Int8Array(ends.length).fill(-1);
    return (row) => {
      // The first word that starts a name decides. The others are often a salt, a form or a maker.
      let fit: number = FIT.none;
      for (let w = 0; w < words.length && fit >= FIT.word; w++) {
        const t = words[w]!;
        // The "c" of "vitamin c" is not a name of its own.
        if (terms[t]!.length < 3 && fit < FIT.none) continue;
        for (let n = 0; n < names.length; n++) {
          const own = names[n]!.fits[t]![names[n]!.ids[row]!]!;
          if (own && own < fit) fit = own;
        }
      }
      let strength = 0;
      if (typed.length) {
        const id = ids[row]!;
        if (strengths[id]! < 0) strengths[id] = strengthFit(text.slice(id ? ends[id - 1]! + 1 : 0, ends[id]), typed);
        strength = strengths[id]!;
      }
      return ((fit * 3 + strength) * 2 + (flags[row]! & GENERIC ? 0 : 1)) * 2 + (priced[row] ? 0 : 1);
    };
  }

  private exactRow(terms: string[], matches: Matches, total: number): number | undefined {
    const words = terms.filter((term) => !amountsOf(term)).join(' ');
    if (!words) return undefined;
    // Without a strength, a brand family such as Ventolin and Ventolin Inhaler is several products.
    const named = [FIT.plain, FIT.brand].reduce((sum, fit) => sum + exactRanks(fit).reduce((of, rank) => of + matches.sizes[rank]!, 0), 0);
    if (named > 1 && !terms.some(amountsOf)) return undefined;
    const names = (['generic', 'brand'] as const).map((column) => {
      const { text, ends, ids } = this.searchColumn(column);
      const same = new Map<number, boolean>();
      return (row: number) => {
        const id = ids[row]!;
        let is = same.get(id);
        if (is === undefined) {
          const from = id ? ends[id - 1]! + 1 : 0;
          is = text.startsWith(words, from) && text.slice(from, ends[id]).replace(/\([^)]*\)/g, ' ').trim() === words;
          same.set(id, is);
        }
        return is;
      };
    });
    let only: number | undefined;
    for (let fit = 0; fit <= FIT.brand; fit++) {
      for (const rank of exactRanks(fit)) {
        if (!matches.sizes[rank]) continue;
        for (const row of ofRank(matches, rank, total)) {
          if (!names.some((same) => same(row))) continue;
          if (only !== undefined) return undefined;
          only = row;
        }
      }
    }
    return only;
  }

  /** Listed names for the first word that is nowhere in the list. */
  private near(terms: string[], marks: Marks[], options: SearchOptions): NonNullable<SearchResult['near']> {
    const word = terms.find((term, t) => /^[a-zñ-]{4,}$/.test(term) && !marks.some(({ found }) => found.some((bits) => bits & (1 << t))));
    if (!word) return [];
    const most = word.length < 6 ? 1 : 2;
    const found: { name: string; apart: number; count: number }[] = [];
    for (const [name, count] of this.names(excludedBy(options))) {
      const apart = lettersApart(word, name, most);
      if (apart <= most) found.push({ name, apart, count });
    }
    found.sort((a, b) => a.apart - b.apart || b.count - a.count);
    const closest: NonNullable<SearchResult['near']> = [];
    for (const { name, apart, count } of found) {
      if (closest.length === 3 || apart > found[0]!.apart) break;
      // The list has misspelt entries too.
      if (found.some((other) => other.count > count * 20 && lettersApart(other.name, name, 1) === 1)) continue;
      const shown = name[0]!.toUpperCase() + name.slice(1);
      const instead = terms.map((term) => (term === word ? shown : term)).join(' ');
      if (this.search(instead, { ...options, page: 1, perPage: 1 }).total) closest.push({ name: shown, query: instead });
    }
    return closest;
  }

  /** The first words of ingredients and brands, with how many products have them. */
  private names(excluded: number): Map<string, number> {
    if (this.firstWords?.excluded === excluded) return this.firstWords.names;
    const names = new Map<string, number>();
    const flags = this.rowFlags();
    const expired = this.expiredRows().rows;
    for (const column of ['generic', 'brand'] as const) {
      const { text, ends, ids, fits } = this.searchColumn(column);
      const counts = new Uint32Array(ends.length);
      for (let i = 0; i < this.count; i++) if (!expired[i] && !(flags[i]! & excluded)) counts[ids[i]!]!++;
      counts.forEach((count, id) => {
        if (!count) return;
        for (let at = id ? ends[id - 1]! + 1 : 0; at < ends[id]!; at++) {
          if (fits![at]! >= FIT.word) continue;
          const name = /^[a-zñ-]{4,}/.exec(text.slice(at, at + 40))?.[0];
          if (name) names.set(name, (names.get(name) ?? 0) + count);
        }
      });
    }
    this.firstWords = { excluded, names };
    return names;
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

  private pricedRows(): Uint8Array {
    if (!this.priced) {
      const { values, ids } = this.pack.column('reg');
      const numbers = new Set(this.prices.flat());
      const byValue = Uint8Array.from(values, (value) => Number(numbers.has(value.trim())));
      this.priced = Uint8Array.from({ length: this.count }, (_, i) => byValue[ids[i]!]!);
    }
    return this.priced;
  }

  private searchColumn(name: Column): SearchColumn {
    let column = this.searched.get(name);
    if (!column) {
      const { joined, values, ids } = this.pack.column(name);
      const text = joinUnits(joined);
      const ends = new Uint32Array(values.length);
      let from = 0;
      for (let i = 0; i < ends.length; i++) {
        const newline = text.indexOf('\n', from);
        ends[i] = newline < 0 ? text.length : newline;
        from = ends[i]! + 1;
      }
      const fits = name === 'generic' ? genericFits(text) : name === 'brand' ? brandFits(text) : undefined;
      this.searched.set(name, (column = { text, ends, ids, ...(fits && { fits }) }));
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

  /** By price within each kind of price, then what has none, by name. */
  private priceOrder(descending: boolean): Uint32Array {
    const key = `price ${descending}`;
    if (this.ordered?.key !== key) {
      const byName = this.order('generic', false);
      const { values, ids } = this.pack.column('reg');
      const places = new Map<string, number>();
      for (const kind of this.prices) for (const number of descending ? [...kind].reverse() : kind) if (!places.has(number)) places.set(number, places.size);
      const last = places.size;
      const place = values.map((value) => places.get(value.trim()) ?? last);
      const priced = byName.filter((row) => place[ids[row]!]! < last).sort((a, b) => place[ids[a]!]! - place[ids[b]!]!);
      const rows = new Uint32Array(this.count);
      rows.set(priced);
      rows.set(byName.filter((row) => place[ids[row]!]! === last), priced.length);
      this.ordered = { key, rows };
    }
    return this.ordered.rows;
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

/** One more than the highest rank, see `ranking`. */
const RANKS = FITS * 12;
/** The ranks of a name that fits this well with just the strength that was typed. */
const exactRanks = (fit: number) => [0, 1, 2, 3].map((more) => fit * 12 + more);

interface Matches {
  rows: Uint32Array;
  /** The rank of each of them. */
  ranks: Uint8Array;
  /** How many there are of each rank. */
  sizes: Uint32Array;
}

function ofRank({ rows, ranks }: Matches, rank: number, total: number, skip = 0, most = total): number[] {
  const found: number[] = [];
  for (let i = 0; i < total && found.length < most; i++) if (ranks[i] === rank && skip-- <= 0) found.push(rows[i]!);
  return found;
}

/** Vitamins that are listed under another name, and are ranked under both. */
const VITAMINS: Record<string, string> = {
  b1: 'thiamine', b2: 'riboflavin', b6: 'pyridoxine', b12: 'cyanocobalamin', c: 'ascorbic', d: 'cholecalciferol', d3: 'cholecalciferol', e: 'tocopher', k: 'phytomenadione',
};
function asVitamin(terms: string[]): string[] | undefined {
  const which = terms.find((term) => Object.hasOwn(VITAMINS, term));
  if (!which || !terms.some((term) => term === 'vitamin' || term === 'vit')) return undefined;
  return [VITAMINS[which]!, `vitamin ${which}`, ...terms.filter((term) => amountsOf(term))];
}

const excludedBy = (asked: SearchOptions) => (asked.showVet ? 0 : VET) | (asked.showSupplement ? 0 : SUPPLEMENT) | (asked.showDevice ? 0 : DEVICE);

/** `others` has, for each term, other names that count as finding it. */
function markTerms({ text, ends, fits }: SearchColumn, terms: string[], others: (readonly string[])[] = []): Marks {
  const found = new Int32Array(ends.length);
  const byTerm = terms.map((term, t) => {
    const best = new Uint8Array(fits ? ends.length : 0);
    for (const name of [term, ...(others[t] ?? [])]) {
      const number = /^\d/.test(name);
      let entry = 0;
      let at = text.indexOf(name);
      while (at >= 0) {
        if (number && !wholeNumbers(text, at, name)) {
          at = text.indexOf(name, at + 1);
          continue;
        }
        while (ends[entry]! < at) entry++;
        found[entry]! |= 1 << t;
        if (!fits) {
          at = text.indexOf(name, ends[entry]!);
          continue;
        }
        let fit = fits[at]!;
        if (fit === FIT.brand && at + name.length === ends[entry]) fit = FIT.plain;
        if (!best[entry] || fit < best[entry]!) best[entry] = fit;
        // Later in the same name it could still fit better.
        at = text.indexOf(name, best[entry]! > FIT.brand ? at + 1 : ends[entry]!);
      }
    }
    return best;
  });
  return { found, fits: byTerm };
}
