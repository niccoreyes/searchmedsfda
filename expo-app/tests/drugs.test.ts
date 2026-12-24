import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drugsFromCsv } from '../src/drugs/csv';
import { DrugEngine } from '../src/drugs/engine';
import { compareVersions, encodePack, Pack, type Drug } from '../src/drugs/pack';
import { drugsFromCodeSystem, refreshDrugs } from '../src/drugs/refresh';

const drug = (reg: string, generic: string, brand: string): Drug => ({
  reg, generic, brand, strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '',
});
const engineOf = (drugs: Drug[]) => new DrugEngine(new Pack(encodePack('1', drugs)));

describe('search', () => {
  const engine = engineOf([
    drug('1', 'Amlodipine + Valsartan', 'Exforge'),
    drug('2', 'Amlodipine', ''),
    drug('3', '', 'EXFOLIATE'),
    drug('4', 'Ampicillin', 'None'),
  ]);

  test('needs every word, in any order, across both names', () => {
    expect(engine.search('EXFO  amlo').rows.map((d) => d.reg)).toEqual(['1']);
    expect(engine.search('am').total).toBe(3);
    expect(engine.search('zzzz')).toEqual({ total: 0, rows: [] });
  });

  test('agrees with a plain scan of the whole shipped list', () => {
    const drugs = drugsFromCsv(readFileSync(join(__dirname, '../../Combined_All_CPR.csv'), 'utf8'));
    const full = engineOf(drugs);
    const tidy = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
    const names = drugs.map((d) => `${tidy(d.generic)}\n${tidy(d.brand)}`);
    expect(full.count).toBe(65475);
    for (const query of ['para', 'amox', 'amlo exfo', 'losartan 50', 'neozep', 'cefuroxime', 'met', 'insulin', 'zzzz', 'salbutamol neb', 'a', '+', 'ñ']) {
      const terms = query.split(' ');
      const expected = drugs.filter((_, i) => terms.every((term) => names[i]!.includes(term)));
      const found = full.search(query);
      expect([query, found.total]).toEqual([query, expected.length]);
      expect(found.rows.map((d) => d.reg)).toEqual(expected.slice(0, 50).map((d) => d.reg.replace(/\s+/g, ' ').trim()));
    }
  });
});

test('CSV: note line, quotes, commas and line breaks inside values', () => {
  const header = 'Registration Number,Generic Name,Brand Name,Dosage Strength,Dosage Form,Classification,Pharmacologic Category,Manufacturer,Expiry Date';
  const [first, second, ...rest] = drugsFromCsv(`Updated as of today\r\n${header}\r\n1,"A, ""B""\nC",X,,,,,,\r\n2,D,,,,,,,2030\r\n`);
  expect(first).toMatchObject({ reg: '1', generic: 'A, "B"\nC', brand: 'X', expiry: '' });
  expect(second).toMatchObject({ reg: '2', brand: '', expiry: '2030' });
  expect(rest).toEqual([]);
});

test('versions compare by number', () => {
  expect(compareVersions('2026.12.10.0810', '2026.12.10.0810')).toBe(0);
  expect(compareVersions('2026.12.10.0810', '2026.9.30.2359')).toBeGreaterThan(0);
});

describe('refresh', () => {
  const concept = (n: number) => ({ code: `R${n}`, display: `Brand ${n}`, property: [{ code: 'genericName', valueString: 'New Drug' }] });
  const codeSystem = (version: string, count: number, sent = count - 1) => ({
    resourceType: 'CodeSystem' as const, status: 'active' as const, content: 'complete' as const, version, count,
    concept: [{ code: 'ROOT', concept: Array.from({ length: sent }, (_, i) => concept(i)) }],
  });
  const answers = (...bodies: unknown[]) => {
    const fetchMock = jest.fn();
    for (const body of bodies) fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body });
    global.fetch = fetchMock;
    return fetchMock;
  };

  test('downloads the list only when the server has a newer one', async () => {
    const same = answers(codeSystem('2.0', 3));
    expect(await refreshDrugs('2.0')).toEqual({ status: 'current', version: '2.0' });
    expect(same).toHaveBeenCalledTimes(1);

    answers(codeSystem('2.1', 3), codeSystem('2.1', 3));
    const outcome = await refreshDrugs('2.0');
    if (outcome.status !== 'updated') throw new Error('expected an update');
    expect(new DrugEngine(new Pack(outcome.packText)).search('new brand').total).toBe(2);
  });

  test('refuses an incomplete list and passes on server errors', async () => {
    expect(() => drugsFromCodeSystem(codeSystem('3', 100, 5))).toThrow('Incomplete');
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(refreshDrugs('1')).rejects.toThrow('503');
  });
});
