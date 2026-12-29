import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { askFor, askLoinc, plainName, readPack } from '../src/labs/catalogue';
import { matchPackage, onRequest } from '../src/labs/packages';
import { ask, countUse, mostRequested, rememberNote, renamed, setFullNames } from '../src/labs/prefs';
import { doubtAbout, namedTest, readLines, readList, searchLabs, splitLines } from '../src/labs/search';
import { RETIRED } from '../src/rxDate';

const labs = readPack(JSON.parse(readFileSync(join(__dirname, '../assets/data/labs.pack'), 'utf8')));

/** The way the first user writes it. */
const SAMPLE = `Request for
CBC with platelet count
Complete Lipid profile
HbA1c
Fasting Blood Sugar (Optional)
BUN
Serum Uric acid
Serum Creatinine
ALT
AST
Alkaline Phosphatase
Serum Electrolytes (Na,K)
Total Calcium
TSH
Complete Urinalysis`;

describe('the list of tests', () => {
  it('gives every code its official name and says which release it is', () => {
    expect(labs.loinc).toBe('2.83');
    for (const { name, codes } of labs.tests) for (const code of codes) expect([name, code.name]).toEqual([name, expect.stringMatching(/\S/)]);
  });

  it('leaves LDH without a code, because the method is not known', () => {
    expect(namedTest(labs, 'LDH')).toMatchObject({ id: 'ldh', codes: [] });
    expect(namedTest(labs, 'lactate dehydrogenase')?.id).toBe('ldh');
    const all = [...labs.tests.flatMap(({ codes }) => codes), ...labs.others].map(({ code }) => code);
    expect(all).not.toContain('2532-0');
    // Either method can still be asked for by its full name.
    expect(all).toEqual(expect.arrayContaining(['14804-9', '14805-6']));
  });

  it('gives a code only where one for ordering surely fits', () => {
    const codesOf = (id: string) => labs.tests.find((test) => test.id === id)!.codes.map(({ code }) => code);
    expect(codesOf('trop-i')).toEqual(['89577-1']);
    expect(codesOf('coombs')).toEqual(['1007-4', '50959-6']);
    expect(codesOf('tpag')).toEqual(['2885-2', '1751-7', '10834-0']);
    for (const id of ['sct', 'u24-albumin', 'phi', 'spirometry']) expect([id, codesOf(id)]).toEqual([id, []]);
  });

  it('offers no code that was taken out, and puts only its own codes in their place', () => {
    const all = new Map([...labs.tests.flatMap(({ codes }) => codes), ...labs.others].map(({ code, name }) => [code, name]));
    for (const [code, instead] of RETIRED) {
      expect(all.has(code)).toBe(false);
      for (const one of instead) expect(all.get(one.code)).toBe(one.name);
    }
  });

  it('has no marks left from the source', () => {
    for (const { name, short, preparation, interference, aliases } of labs.tests) {
      expect(`${name} ${short} ${preparation} ${interference} ${aliases.join(' ')}`).not.toMatch(/<\/?\w|[@|]|&\w+;|undefined/);
      expect(preparation).toMatch(/^$|^[A-Z].*\.$/);
      expect(interference).toMatch(/^$|^[A-Z].*[^.,\s]$/);
    }
  });

  it('tells the doctor what to instruct, not the patient whom to ask', () => {
    for (const { preparation } of labs.tests) expect(preparation).not.toMatch(/doctor|physician|\byou\b|\byour\b|\bask\b|\btell\b|guideline/i);
  });

  it('has shorthand that is shorter and never means two tests', () => {
    const seen = new Map<string, string>();
    for (const { id, name, short, common } of labs.tests) {
      expect(short.length).toBeLessThanOrEqual(name.length);
      if (!common) continue;
      expect([short, seen.get(short.toLowerCase())]).toEqual([short, undefined]);
      seen.set(short.toLowerCase(), id);
      expect([short, namedTest(labs, short)?.id]).toEqual([short, id]);
    }
  });

  it('knows an instruction, or that none is needed, for all that is asked for most', () => {
    expect(labs.top).toHaveLength(40);
    expect(labs.top.slice(0, 12).map(({ id }) => id)).toEqual(expect.arrayContaining(['cbc', 'fbs', 'lipid', 'creatinine', 'ua']));
    for (const { id, preparation, checked } of labs.top) expect([id, Boolean(preparation) || checked]).toEqual([id, true]);
  });
});

describe('writing a request', () => {
  it('splits a list at lines and at commas outside brackets', () => {
    expect(splitLines('CBC, Serum Electrolytes (Na,K), FBS')).toEqual(['CBC', 'Serum Electrolytes (Na,K)', 'FBS']);
    expect(splitLines('Request for:\n1. CBC\n- FBS\n\n• TSH')).toEqual(['CBC', 'FBS', 'TSH']);
  });

  it('knows every line of the usual check-up, keeps its wording and what is optional', () => {
    setFullNames(true);
    const lines = readList(labs, SAMPLE);
    expect(lines).toHaveLength(14);
    expect(lines.map(({ name, optional }) => name + (optional ? ' (Optional)' : ''))).toEqual(SAMPLE.split('\n').slice(1));
    expect(lines.filter(({ codes }) => !codes.length)).toEqual([]);
    expect(lines.map(({ test }) => test)).toEqual(['cbc', 'lipid', 'hba1c', 'fbs', 'bun', 'uric', 'creatinine', 'alt', 'ast', 'alp', 'na-k', 'calcium', 'tsh', 'ua']);
  });

  it('keeps a line it does not know as typed', () => {
    expect(readList(labs, 'Special thing')).toEqual([{ test: '', name: 'Special thing', codes: [], preparation: '', optional: false }]);
  });

  it.each([
    ['cbc', 'cbc'], ['fbs', 'fbs'], ['sgpt', 'alt'], ['SGOT', 'ast'], ['u/a', 'ua'], ['lipid', 'lipid'], ['crea', 'creatinine'], ['hba', 'hba1c'],
    ['ft4', 'ft4'], ['thyroid ultrasound', 'us-thyroid'], ['chest xray', 'cxr'], ['chest x-ray', 'cxr'], ['whole abdomen', 'us-wab'], ['2d echo', 'echo'],
    ['protime', 'pt'], ['na', 'na'], ['stool', 'stool-cs'], ['dengue', 'dengue-ns1'], ['ecg', 'ecg'], ['psa', 'psa'], ['esr', 'esr'], ['pap', 'pap'],
  ])('finds %s', (typed, id) => {
    expect(searchLabs(labs, typed).tests[0]?.id).toBe(id);
  });

  it('also finds packages and the rest of LOINC', () => {
    expect(searchLabs(labs, 'renal health').packages.map(({ id }) => id)).toContain('renal');
    const [code] = searchLabs(labs, 'zika igm').others;
    expect(code?.name).toMatch(/Zika/);
    expect(askLoinc(code!).codes).toEqual([code]);
  });

  it('writes an official name without the kind of measurement', () => {
    expect(plainName('Glucose [Mass/volume] in Serum or Plasma')).toBe('Glucose in Serum or Plasma');
  });

  it('does not guess between tests that share a word', () => {
    expect(namedTest(labs, 'electrolytes')?.id ?? 'none').toMatch(/^(na-k|na-k-cl|none)$/);
    expect(namedTest(labs, 'x')).toBeUndefined();
  });
});

describe('the way one doctor writes', () => {
  beforeEach(() => localStorage.clear());
  beforeEach(() => setFullNames(false));

  it('uses shorthand, unless what was typed is as short', () => {
    expect(readList(labs, 'Complete Lipid profile, SGPT, Fasting Blood Sugar (optional), Unknown thing').map(({ name, optional }) => [name, optional])).toEqual([
      ['Lipid profile', false], ['SGPT', false], ['FBS', true], ['Unknown thing', false],
    ]);
  });

  it.each('CBC,FBS,RBS,HbA1c,BUN,Crea,Creatinine,BUA,Uric acid,SGPT,SGOT,ALP,GGT,TPAG,B1B2,Na,K,Cl,Ca,iCa,Mg,Phos,Lipid profile,TSH,FT3,FT4,UA,Urinalysis,Fecalysis,FOBT,ESR,CRP,hsCRP,PT INR,PTT,aPTT,D-dimer,HBsAg,Anti-HBs,Anti-HCV,HIV,RPR,VDRL,Ferritin,Vitamin D,B12,Folate,PSA,CEA,AFP,CA-125,CXR,ECG,2D echo,Urine CS,Blood CS,Trop I,NT-proBNP,ABG,Beta hCG,Pap smear,ANA,RF,ASO,Procalcitonin,UACR'.split(','))('knows %s as doctors type it', (typed) => {
    expect(readList(labs, typed)[0]?.test).not.toBe('');
  });

  it('reads back its own names, commas and all', () => {
    expect(readList(labs, 'CT Scan, Head (Plain)\nNa/K, CBC').map(({ test }) => test)).toEqual(['ct-head', 'na-k', 'cbc']);
  });

  it('changes names both ways, but not the ones the doctor reworded', () => {
    const lines = [{ ...ask(labs.byId.get('fbs')!), key: '1' }, { ...ask(labs.byId.get('alt')!), name: 'SGPT', key: '2' }];
    const full = renamed(lines, labs, true);
    expect(full.map(({ name }) => name)).toEqual(['Fasting Blood Sugar', 'SGPT']);
    expect(renamed(full, labs, false)).toEqual(lines);
  });

  it('remembers instructions until they are taken back', () => {
    const fbs = labs.byId.get('fbs')!;
    rememberNote('fbs', 'NPO from 10 PM.');
    expect(ask(fbs).preparation).toBe('NPO from 10 PM.');
    expect(localStorage.getItem('rx-expo-lab-preferences')).toContain('NPO from 10 PM.');
    rememberNote('fbs');
    expect(ask(fbs).preparation).toBe(fbs.preparation);
  });

  it('puts what is asked for again and again first', () => {
    for (let i = 0; i < 3; i++) countUse(['hla-b27']);
    countUse(['anca']);
    const { used } = JSON.parse(localStorage.getItem('rx-expo-lab-preferences')!) as { used: Record<string, number> };
    const most = mostRequested(labs, used);
    expect(most[0]!.id).toBe('hla-b27');
    expect(most.map(({ id }) => id)).not.toContain('anca');
    expect(most).toHaveLength(labs.top.length);
  });
});

describe('packages', () => {
  const lines = (...ids: string[]) => ids.map((id) => askFor(labs.byId.get(id)!));

  it('recognises the usual check-up as the Basic Health Package', () => {
    const match = matchPackage(labs, readList(labs, SAMPLE))!;
    expect(match.pack.id).toBe('basic-health');
    expect(match.missing).toEqual([]);
    expect(match.beyond).toEqual([]);
    expect(match.imaging.map(({ id }) => id)).toEqual(['cxr', 'ecg', 'us-wab']);
  });

  it('finds every package from its own tests', () => {
    for (const pack of labs.packages) {
      const match = matchPackage(labs, [...pack.tests, ...pack.imaging].map((test) => askFor(test)));
      if (pack.tests.length + pack.imaging.length < 3) continue;
      expect([pack.id, match?.missing, match?.beyond]).toEqual([pack.id, [], []]);
    }
  });

  it('stays quiet when only a few common tests are asked for', () => {
    expect(matchPackage(labs, lines('cbc', 'ua'))).toBeUndefined();
    expect(matchPackage(labs, [])).toBeUndefined();
  });

  it('does not take a simpler test for the larger one', () => {
    for (const [larger, simpler] of [['hiv-combo', 'hiv'], ['cxr-pal', 'cxr'], ['us-breast-cf', 'us-breast'], ['mammo-tomo', 'mammo']]) {
      const [more, less] = [labs.byId.get(larger!)!.covers, labs.byId.get(simpler!)!.covers];
      expect(less.every((id) => more.includes(id))).toBe(true);
      expect(more.every((id) => less.includes(id))).toBe(false);
    }
  });

  it('counts what of a package is asked for, also inside other lines', () => {
    const pack = labs.packages.find(({ tests }) => tests.some(({ id }) => id === 'lipid') && tests.some(({ id }) => id === 'fbs')) ?? labs.packages[0]!;
    const everything = [...pack.tests, ...pack.imaging].map((test) => askFor(test));
    const other = askFor(labs.tests.find((test) => ![...pack.tests, ...pack.imaging].some((own) => test.covers.some((id) => own.covers.includes(id))))!);
    expect(onRequest(pack, [], labs.byId).missing).toHaveLength(everything.length);
    expect(onRequest(pack, [other, ...everything.slice(1)], labs.byId)).toMatchObject({ lines: everything.slice(1), missing: [{ id: everything[0]!.test }] });
    expect(onRequest(pack, [other, ...everything], labs.byId).missing).toEqual([]);
  });
});

describe('a list as it is written by hand', () => {
  beforeEach(() => localStorage.clear());
  /** What each line became: the id, or `?` for a question and `=` for a line without one, with its words. */
  const read = (text: string) => readList(labs, text).map(({ test, name, unsure }) => test || `${unsure ? '?' : '='}${name}`);

  it.each([
    ['CBC FBS HbA1c', ['cbc', 'fbs', 'hba1c']],
    ['FBS LIPID PROFILE HBA1C', ['fbs', 'lipid', 'hba1c']],
    ['CBC/UA/FA', ['cbc', 'ua', 'fecalysis']],
    ['Na/K, CBC w/ plt', ['na-k', 'cbc']],
    ['Serum Electrolytes (Na, K, Cl)', ['na-k-cl']],
    ['1.CBC 2.UA 3) FBS', ['cbc', 'ua', 'fbs']],
    ['Request for: CBC, UA', ['cbc', 'ua']],
    ['CBC . FBS . UA', ['cbc', 'fbs', 'ua']],
    ['CBC, glucose, creatinin, lipd profile', ['cbc', '?glucose', '?creatinin', '?lipd profile']],
    ['PT, PTT', ['?PT', 'ptt']],
    ['KUB, BNP, hemoglobin', ['?KUB', '?BNP', '?hemoglobin']],
    ['gout, wilson, discharge', ['?gout', '?wilson', '?discharge']],
    ['FBS x 2, CBC q6h', ['=FBS x 2', '=CBC q6h']],
    ['FBS x 2. UA', ['=FBS x 2. UA']],
    ['ihi, dugo', ['=ihi', '=dugo']],
    ['AST/ALT ratio', ['=AST/ALT ratio']],
  ])('reads %s', (typed, expected) => expect(read(typed)).toEqual(expected));

  it('does not take the end of a name for a test of its own', () => {
    expect(read('Dengue IgG, IgM')).toEqual(['dengue-igg-igm']);
    expect(read('IgG, IgA, IgM')).toEqual(['igg', 'iga', 'igm']);
    for (const typed of ['CMV IgG/IgM', 'CMV IgG, IgM']) {
      expect(read(typed)).toEqual(['?CMV IgG/IgM']);
      expect(doubtAbout(labs, 'CMV IgG/IgM')).toMatchObject({ panel: true, tests: [{ id: 'cmv-igg' }, { id: 'cmv-igm' }] });
    }
    expect(read('Dengue NS1, IgG, IgM')).toEqual(['?Dengue NS1/IgG/IgM']);
    expect(read('Free T3/T4')).toEqual(['=Free T3/T4']);
    expect(read('Random urine Na/K')).toEqual(['?Random urine Na/K']);
  });

  it('writes the capitals of the list and keeps the word that was chosen', () => {
    expect(readList(labs, 'hba1c, crea, fbs, sgpt').map(({ name }) => name)).toEqual(['HbA1c', 'Crea', 'FBS', 'SGPT']);
  });

  it('takes a package for its tests', () => {
    const [pack, ...rest] = readLines(labs, 'Basic Health Package, ESR, FT4');
    expect(pack).toMatchObject({ pack: { id: 'basic-health' } });
    expect(pack!.asked).toHaveLength(17);
    expect(rest.flatMap(({ asked }) => asked.map(({ test }) => test))).toEqual(['esr', 'ft4']);
  });

  it('asks with all the tests that a word stands for', () => {
    expect(doubtAbout(labs, 'glucose')).toMatchObject({ ask: 'Which glucose?', panel: false, tests: [{ id: 'fbs' }, { id: 'rbs' }] });
    expect(doubtAbout(labs, 'TFT')).toMatchObject({ panel: true, tests: [{ id: 'tsh' }, { id: 'ft4' }, { id: 'ft3' }] });
    expect(doubtAbout(labs, 'zzz')).toBeUndefined();
  });

  it('finds by category, what is asked for often before scans', () => {
    const first = (query: string, count: number) => searchLabs(labs, query).tests.slice(0, count).map(({ id }) => id);
    expect(first('thyroid', 4).sort()).toEqual(['anti-tpo', 'ft3', 'ft4', 'tsh']);
    expect(first('kidney', 2).sort()).toEqual(['bun', 'creatinine']);
    expect(first('liver function', 1)).toEqual(['alt']);
  });
});
