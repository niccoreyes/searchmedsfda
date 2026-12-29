import { drugsFromCsv } from '../src/drugs/csv';
import { DrugEngine } from '../src/drugs/engine';
import { compareVersions, encodePack, Pack, type Drug } from '../src/drugs/pack';
import { refreshDrugs } from '../src/drugs/refresh';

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
  const drug = (n: number): Drug => ({ reg: `R${n}`, generic: 'New Drug', brand: `Brand ${n}`, strength: '', form: '', classification: '', category: '', manufacturer: '', expiry: '' });
  const pack = encodePack('2.1', [drug(1), drug(2)]);
  const answers = (...bodies: (object | string)[]) => {
    const fetchMock = jest.fn();
    for (const body of bodies) fetchMock.mockResolvedValueOnce({ ok: true, json: async () => body, text: async () => body });
    global.fetch = fetchMock;
    return fetchMock;
  };

  test('downloads the list only when our website has a newer one', async () => {
    const same = answers({ version: '2.0', count: 2 });
    expect(await refreshDrugs('2.0')).toEqual({ status: 'current', version: '2.0' });
    expect(same.mock.calls.map(([url]) => url)).toEqual(['/drugs/latest.json']);

    const newer = answers({ version: '2.1', count: 2 }, pack);
    const outcome = await refreshDrugs('2.0');
    if (outcome.status !== 'updated') throw new Error('expected an update');
    expect(newer.mock.calls.map(([url]) => url)).toEqual(['/drugs/latest.json', '/drugs/2.1.pack']);
    expect(new DrugEngine(new Pack(outcome.packText)).search('new brand').total).toBe(2);
  });

  test('refuses an incomplete list, another list or another page, and passes on server errors', async () => {
    answers({ version: '2.1', count: 3 }, pack);
    await expect(refreshDrugs('2.0')).rejects.toThrow('Incomplete');
    answers({ version: '2.2', count: 2 }, pack);
    await expect(refreshDrugs('2.0')).rejects.toThrow('Incomplete');
    answers({ version: '2.1', count: 2 }, '<!doctype html>');
    await expect(refreshDrugs('2.0')).rejects.toThrow();
    answers({ message: 'hello' });
    await expect(refreshDrugs('2.0')).rejects.toThrow();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(refreshDrugs('1')).rejects.toThrow('503');
  });
});
