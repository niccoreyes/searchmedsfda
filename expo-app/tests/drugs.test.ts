import { drugsFromCsv } from '../src/drugs/csv';
import { DrugEngine } from '../src/drugs/engine';
import { compareVersions, Pack } from '../src/drugs/pack';
import { drugsFromCodeSystem, refreshDrugs } from '../src/drugs/refresh';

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
