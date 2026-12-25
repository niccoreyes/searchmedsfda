/** The file made by `scripts/build-yakap-data.mts` from data/yakap.tsv. */
export interface GamotList {
  /** The circular it is printed in, such as "2026-0018". */
  circular: string;
  title: string;
  /** The first day it is in effect, as 2026-11-01. */
  from: string;
  /** Preparations printed in it. */
  count: number;
  /** Forms and content of the preparations that can be told apart by name, strength and form. */
  rows: [string, string][];
  /** Entries of the FDA list matched by meaning: generic name, strength, form and, where only it decides, brand, a line each. */
  texts: string[];
}

export interface GamotPack {
  /** Oldest first. */
  lists: GamotList[];
}

/** The list in effect on a day. None before the first one. */
export function listOn(pack: GamotPack, now = Date.now()): GamotList | undefined {
  const day = new Date(now);
  const today = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  return pack.lists.filter(({ from }) => from <= today).at(-1);
}
