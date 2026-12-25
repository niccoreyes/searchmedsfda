/** The file made by `scripts/build-lab-data.mts`. Short arrays, because it is downloaded. */
export interface LabPack {
  /** The LOINC release of all codes and names. */
  loinc: string;
  /** The day the preparation guidelines were read. */
  read: string;
  groups: string[];
  /** id, name, group, shorthand, other names, LOINC codes, preparation, what affects the result, 1 when a guideline was read for it, tests it includes. */
  tests: [string, string, number, string, string, string, string, string, 0 | 1, string][];
  /** The tests asked for most, first the most frequent. */
  top: string;
  /** id, name, section, laboratory tests, imaging, optional tests. */
  packages: [string, string, string, string, string, string][];
  /** Official names of the codes above. */
  names: Record<string, string>;
  /** Other orderable LOINC tests, most often requested first: code, tab, official name. */
  others: string;
}
