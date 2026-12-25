import type { LoincCode, RequestedTest } from '../prescription';
import type { LabPack } from './pack';

export interface LabTest {
  id: string;
  /** As doctors write it. */
  name: string;
  /** The shorthand for it, or the same name when there is none. */
  short: string;
  group: string;
  /** Among the usual tests, not only in the long list of the laboratory. */
  common: boolean;
  /** Abbreviations and other names, for searching. */
  aliases: string[];
  /** Those of `aliases` that only lead to it, such as "gout" for uric acid. They do not name it. */
  hints: string[];
  codes: LoincCode[];
  /** What the patient does before it. */
  preparation: string;
  /** Medicines and food that change the result. */
  interference: string;
  /** Whether a guideline was read for it: then an empty preparation means that none is needed. */
  checked: boolean;
  /** The single tests in it, itself among them, for comparing lists. */
  covers: string[];
}

export interface LabPackage {
  id: string;
  name: string;
  section: string;
  /** Laboratory tests, then imaging that every version of the package has. */
  tests: LabTest[];
  imaging: LabTest[];
  optional: LabTest[];
}

export interface Catalogue {
  loinc: string;
  read: string;
  groups: string[];
  tests: LabTest[];
  byId: Map<string, LabTest>;
  /** Asked for most, first the most frequent. */
  top: LabTest[];
  packages: LabPackage[];
  /** Orderable LOINC tests that have no name of their own here. */
  others: LoincCode[];
}

const words = (text: string) => text.split(' ').filter(Boolean);

export function readPack(pack: LabPack): Catalogue {
  const tests = pack.tests.map(([id, name, group, short, aliases, codes, preparation, interference, checked, covers]): LabTest => ({
    id,
    name,
    short: short || name,
    group: pack.groups[group]!,
    common: group < pack.groups.length - 1,
    aliases: aliases.split(';').filter(Boolean).map((alias) => alias.replace(/^~/, '')),
    hints: aliases.split(';').filter((alias) => alias.startsWith('~')).map((alias) => alias.slice(1)),
    codes: words(codes).map((code) => ({ code, name: pack.names[code]! })),
    preparation,
    interference,
    checked: checked === 1,
    covers: covers ? words(covers) : [id],
  }));
  const byId = new Map(tests.map((test) => [test.id, test]));
  const list = (ids: string) => words(ids).map((id) => byId.get(id)!);
  return {
    loinc: pack.loinc,
    read: pack.read,
    groups: pack.groups,
    tests,
    byId,
    top: list(pack.top),
    packages: pack.packages.map(([id, name, section, laboratory, imaging, optional]) => ({
      id, name, section, tests: list(laboratory), imaging: list(imaging), optional: list(optional),
    })),
    others: pack.others.split('\n').filter(Boolean).map((line) => {
      const [code, name] = line.split('\t');
      return { code: code!, name: name! };
    }),
  };
}

export type Asked = Omit<RequestedTest, 'key'>;

/** Categories of `labs/tests.tsv` that are not sent to the laboratory. */
export const IMAGING = new Set(['X-ray', 'Ultrasound', 'Heart studies', 'Other imaging and studies']);

export const askFor = ({ id, name, codes, preparation }: LabTest, optional = false): Asked => ({ test: id, name, codes, preparation, optional });
export const askTyped = (name: string, optional = false): Asked => ({ test: '', name, codes: [], preparation: '', optional });
/** An official name without what it measures, which a request does not need: "Glucose in Serum or Plasma". */
export const plainName = (name: string) => name.replace(/ \[[^\]]*\]/g, '');
export const askLoinc = (code: LoincCode): Asked => ({ ...askTyped(plainName(code.name)), codes: [code] });

/** Whether two lines ask for the same thing. */
export const sameTest = (a: Asked, b: Asked) =>
  a.test || b.test ? a.test === b.test : a.codes.length && b.codes.length ? a.codes[0]!.code === b.codes[0]!.code : low(a.name) === low(b.name);

export const low = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();
