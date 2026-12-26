/** @jest-environment node */
import { createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { BackupTrouble, groupsOf, MANIFEST, pack, readable, unpack, type Records } from '../src/backup/bulk';
import { isEmpty, isSame, plan } from '../src/backup/merge';
import { isDue } from '../src/backup/note';
import { readSealed, seal, WrongBackupPassphrase } from '../src/backup/sealed';
import { toFhir, type Request } from '../src/fhir/map';
import { PNG, sample } from './samples';

const random = (n: number) => randomBytes((n * 3) / 4).toString('base64');

jest.mock('../src/backup/keep', () => ({ readKept: () => undefined, writeKept: () => {} }));
jest.mock('../src/backup/crypto', () => jest.requireActual('../src/backup/crypto.web'));

const PASSPHRASE = 'contraseña larga ng Niña';
function records(count: number, pages = 2): Records {
  const all: Records = { patients: [], requests: [] };
  for (let n = 0; n < count; n++) {
    for (let page = 0; page < pages; page++) {
      const { rx, saved } = sample(n, page);
      const { patient, requests } = toFhir(rx, saved);
      if (page === pages - 1) all.patients.push(patient);
      all.requests.push(...requests);
    }
  }
  return all;
}
const some = records(70);
const EMPTY: Records = { patients: [], requests: [] };
const byId = <T extends { id?: string }>(list: T[]) => [...list].sort((a, b) => (a.id! < b.id! ? -1 : 1));
const flat = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');
const zipped = pack(some, { signatures: true });

test('everything comes back as it was: names with accents, every kind of signature, medicines and lab tests', async () => {
  const file = await seal(zipped, PASSPHRASE);
  const found = unpack(await readSealed(file).open(PASSPHRASE.normalize('NFD')));
  expect(byId(found.patients)).toEqual(byId(some.patients));
  expect(byId(found.groups.flatMap(({ requests }) => requests))).toEqual(byId(some.requests));
  expect(JSON.stringify(byId(found.patients))).toBe(JSON.stringify(byId(some.patients)));
  expect(new Set(some.requests.map((r) => r.extension?.[0]?.valueSignature?.sigFormat))).toEqual(new Set([undefined, 'image/png', 'image/svg+xml']));
});

test('nobody can read who is in a backup, and two of the same are not alike', async () => {
  const [one, two] = [flat(await seal(zipped, PASSPHRASE)), flat(await seal(zipped, PASSPHRASE))];
  expect(one).toMatch(/^[\w-]+(\.[\w-]+){4}$/);
  for (const word of ['Dela Pe', 'Muñoz', 'Mabini', 'Patient', 'Amoxicillin']) expect(one).not.toContain(word);
  expect(one.split('.').filter((part, i) => part === two.split('.')[i])).toEqual([]);
  const header = JSON.parse(Buffer.from(one.split('.')[0]!, 'base64url').toString()) as object;
  expect(header).toMatchObject({ alg: 'PBES2-HS256+A128KW', enc: 'A256GCM', p2c: 600_000, version: 1 });
});

test('it is a standard JWE, so another program opens it with the passphrase', async () => {
  const [head, wrapped, iv, data, tag] = flat(await seal(zipped, PASSPHRASE)).split('.') as [string, string, string, string, string];
  const { p2s, p2c } = JSON.parse(Buffer.from(head, 'base64url').toString()) as { p2s: string; p2c: number };
  const outer = pbkdf2Sync(PASSPHRASE.normalize('NFKC'), Buffer.concat([Buffer.from('PBES2-HS256+A128KW\0'), Buffer.from(p2s, 'base64url')]), p2c, 16, 'sha256');
  const unwrap = createDecipheriv('id-aes128-wrap', outer, Buffer.alloc(8, 0xa6));
  const key = Buffer.concat([unwrap.update(Buffer.from(wrapped, 'base64url')), unwrap.final()]);
  const open = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url')).setAAD(Buffer.from(head)).setAuthTag(Buffer.from(tag, 'base64url'));
  expect(Buffer.concat([open.update(Buffer.from(data, 'base64url')), open.final()]).equals(Buffer.from(zipped))).toBe(true);
});

test('the files follow the Bulk Data guide: one type per file, one resource per line, and a manifest that counts them', () => {
  const files = unzipSync(zipped);
  expect(Object.keys(files).sort()).toEqual(['Binary.ndjson', 'MedicationRequest.ndjson', 'Patient.ndjson', 'README.txt', 'ServiceRequest.ndjson', MANIFEST]);
  const manifest = JSON.parse(strFromU8(files[MANIFEST]!)) as { output: { type: string; url: string; count: number; fileSize: number }[] };
  // Exactly the fields of version 4.0.0, which has no `request` and calls errors `outcome`.
  expect(Object.keys(manifest)).toEqual(['manifestType', 'transactionTime', 'requiresAccessToken', 'outputFormat', 'output']);
  for (const { type, url, count, fileSize } of manifest.output) {
    const lines = strFromU8(files[url]!).trimEnd().split('\n').map((line) => JSON.parse(line) as { resourceType: string });
    expect([lines.length, files[url]!.length]).toEqual([count, fileSize]);
    expect(new Set(lines.map(({ resourceType }) => resourceType))).toEqual(new Set([type]));
  }
});

test('an export for another system leaves the signature out unless it is asked for', () => {
  const text = (zip: Uint8Array) => Object.values(unzipSync(zip)).map((file) => strFromU8(file)).join('');
  expect(text(pack(some, { signatures: true }))).toContain('valueSignature');
  expect(text(pack(some, { signatures: false }))).not.toMatch(/valueSignature|image\/png|svg|"Binary"/);
});

test('a record that restoring would refuse is counted when the backup is made, and does not spoil it', () => {
  const [first, ...rest] = some.requests as [Request, ...Request[]];
  const { left, ...good } = readable({ patients: some.patients, requests: [{ ...first, groupIdentifier: { value: '' } } as Request, ...rest] });
  expect(left).toBe(1);
  expect(plan(unpack(pack(good, { signatures: true })), EMPTY).added.patients).toBe(70);
  expect(readable(some)).toMatchObject({ left: 0 });
});

test('the reminder comes for the first backup, then after a week with newer patients, and stays away once closed', () => {
  const now = Date.parse('2026-12-26T00:00:00Z');
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
  expect(isDue({}, undefined, now)).toBe(false);
  expect(isDue({}, ago(0), now)).toBe(true);
  expect(isDue({ made: ago(8) }, ago(9), now)).toBe(false);
  expect(isDue({ made: ago(8) }, ago(1), now)).toBe(true);
  expect(isDue({ made: ago(6) }, ago(1), now)).toBe(false);
  expect(isDue({ closed: ago(29) }, ago(1), now)).toBe(false);
  expect(isDue({ closed: ago(31) }, ago(1), now)).toBe(true);
});

test('a wrong passphrase says so', async () => {
  const backup = readSealed(await seal(zipped, PASSPHRASE));
  for (const wrong of ['', 'contrasena larga ng Nina', `${PASSPHRASE} `]) await expect(backup.open(wrong)).rejects.toThrow(WrongBackupPassphrase);
});

test('a backup that was cut off, or changed anywhere, is refused', async () => {
  const file = await seal(pack(records(3), { signatures: true }), PASSPHRASE);
  const refused = async (bytes: Uint8Array) => {
    const outcome = await (async () => readSealed(bytes).open(PASSPHRASE))().then(() => 'opened', (error: unknown) => error);
    expect(outcome instanceof BackupTrouble || outcome instanceof WrongBackupPassphrase).toBe(true);
  };
  for (const part of [0, 0.1, 0.5, 0.9, 0.9999]) await refused(file.slice(0, Math.floor(file.length * part)));
  const dots = [...file.keys()].filter((i) => file[i] === 46);
  for (const at of [5, ...dots.flatMap((dot) => [dot, dot + 3]), file.length - 3]) {
    const changed = file.slice();
    changed[at] = changed[at] === 65 ? 66 : 65;
    await refused(changed);
  }
  await refused(strToU8('Name,Age\nMaria,34\n'));
  await refused(new Uint8Array(100e6 + 1));
}, 60_000);

test('settings that are weak, or would keep a phone busy for hours, are refused before any work', () => {
  const head = (header: object) => strToU8(`${Buffer.from(JSON.stringify({ alg: 'PBES2-HS256+A128KW', enc: 'A256GCM', p2s: 'AAAA', p2c: 600_000, kind: 'rx-builder-backup', version: 1, made: '2026-12-26T00:00:00Z', ...header })).toString('base64url')}.a.b.c.d`);
  expect(() => readSealed(head({}))).not.toThrow();
  for (const bad of [{ p2c: 1 }, { p2c: 2e9 }, { p2c: '600000' }, { alg: 'dir' }, { enc: 'none' }, { made: 'x' }, { p2s: 5 }]) expect(() => readSealed(head(bad))).toThrow(/damaged/);
  expect(() => readSealed(head({ version: 2 }))).toThrow(/newer version/);
  expect(() => readSealed(head({ kind: 'other' }))).toThrow(/not a backup/);
});

describe('what is inside is not trusted either', () => {
  const small = records(2, 1);
  type Files = Record<string, string>;
  const remake = (change: (files: Files) => void, recount = true) => {
    const files = Object.fromEntries(Object.entries(unzipSync(pack(small, { signatures: true }))).map(([name, body]) => [name, strFromU8(body)]));
    change(files);
    if (recount) {
      const manifest = JSON.parse(files[MANIFEST]!) as { output: { url: string; count: number }[] };
      manifest.output.forEach((one) => (one.count = (files[one.url] ?? '').split('\n').length - 1));
      files[MANIFEST] = JSON.stringify(manifest);
    }
    return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
  };
  const inPatients = (from: string | RegExp, to: string) => (files: Files) => {
    const next = files['Patient.ndjson']!.replace(from, to);
    expect(next).not.toBe(files['Patient.ndjson']);
    files['Patient.ndjson'] = next;
  };
  const inMedicines = (from: string | RegExp, to: string) => (files: Files) => {
    const next = files['MedicationRequest.ndjson']!.replace(from, to);
    expect(next).not.toBe(files['MedicationRequest.ndjson']);
    files['MedicationRequest.ndjson'] = next;
  };
  test.each<[string, (files: Files) => void]>([
    ['another type of resource', inPatients('"Patient"', '"Observation"')],
    ['an id that is a path', inPatients(/"id":"[^"]*"/, '"id":"../../x"')],
    ['no id', inPatients(/"id":"[^"]*",/, '')],
    ['a name that is not text', inPatients(/"text":"[^"]*"/, '"text":{"a":1}')],
    ['a name without end', inPatients(/"text":"[^"]*"/, `"text":"${'a'.repeat(1e6 + 1)}"`)],
    ['a time that is none', inPatients(/"lastUpdated":"[^"]*"/, '"lastUpdated":"tomorrow"')],
    ['the same patient twice', (files) => (files['Patient.ndjson'] = files['Patient.ndjson']!.repeat(2))],
    ['half a line', (files) => (files['Patient.ndjson'] = files['Patient.ndjson']!.slice(0, -20))],
    ['a file that the manifest does not list', (files) => (files['Observation.ndjson'] = '{}\n')],
    ['a medicine for a patient who is not in it', inMedicines(/"reference":"Patient\/[^"]*"/, '"reference":"Patient/other"')],
    ['a prescription without id', inMedicines(/"groupIdentifier":\{[^}]*\},/, '')],
    ['a signature that is not a picture', (files) => {
      files['Binary.ndjson'] = files['Binary.ndjson']!.replace(/"data":"iVBOR[^"]*"/g, '"data":"PHNjcmlwdD4="');
    }],
    ['a signature whose picture is missing', inMedicines(/"Binary\/[^"]*"/, '"Binary/other"')],
    ['two pictures with one id', (files) => (files['Binary.ndjson'] += files['Binary.ndjson']!.split('\n')[0]!.replace(/"data":"[^"]*"/, '"data":"iVBORw0KGgoAAAA"') + '\n')],
    ['a picture that would fill all memory', (files) => {
      files['Binary.ndjson'] = files['Binary.ndjson']!.replace(/"data":"iVBORw0KGgoAAAANSUhEUgAAAAIAAAAC/g, '"data":"iVBORw0KGgoAAAANSUhEUgD///8A////');
    }],
  ])('%s', (_, change) => {
    expect(() => unpack(remake(change))).toThrow(BackupTrouble);
  });
  test('fewer lines than the manifest says', () => {
    expect(() => unpack(remake((files) => (files['Patient.ndjson'] = files['Patient.ndjson']!.split('\n').slice(1).join('\n')), false))).toThrow(BackupTrouble);
  });
  test('a small file that unpacks to more than a phone can hold', () => {
    expect(() => unpack(zipSync({ [MANIFEST]: strToU8('{}'), 'Patient.ndjson': new Uint8Array(65e6) }))).toThrow(BackupTrouble);
  });
  test('what the app would not write itself does not come in, and markup stays text', () => {
    const { patients } = unpack(remake(inPatients(/"name":\[/, '"photo":[{"url":"https://example.com/x"}],"link":[{"a":1}],"name":[')));
    expect(JSON.stringify(patients)).not.toMatch(/photo|example\.com/);
    expect(unpack(remake(inPatients(/"text":"[^"]*"/, '"text":"<img src=x onerror=alert(1)>\\u0007"'))).patients[0]!.name![0]!.text).toBe('<img src=x onerror=alert(1)>\u0007');
  });
});

describe('restoring', () => {
  const found = unpack(zipped);
  const later = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86_400_000).toISOString();
  /** The same records, with the first patient and the first prescription changed at another time. */
  const changed = (days: number): Records => {
    const { rx } = sample(1, 0);
    const [patient] = [some.patients[1]!];
    const saved = some.requests.find((r) => groupsOf([r])[0]![0] === rx.id)!.meta!.lastUpdated!;
    const next = toFhir({ ...rx, items: [{ ...rx.items[0]!, sig: 'Changed' }] }, later(saved, days));
    return {
      patients: some.patients.map((one) => (one.id === patient.id ? { ...one, meta: { lastUpdated: later(one.meta!.lastUpdated!, days) }, address: [{ text: 'Moved' }] } : one)),
      requests: [...some.requests.filter((r) => groupsOf([r])[0]![0] !== rx.id), ...next.requests],
    };
  };
  test('on an empty device adds all, and a second time nothing', () => {
    const all = plan(found, EMPTY);
    expect(all.added).toEqual({ patients: 70, groups: groupsOf(some.requests).length });
    expect(isEmpty(plan(found, some))).toBe(true);
    expect(isSame(all, plan(found, EMPTY))).toBe(true);
    expect(isSame(all, plan(found, { patients: some.patients.slice(0, 1), requests: [] }))).toBe(false);
    expect(isSame(plan(found, changed(+400)), plan(found, changed(-400)))).toBe(false);
    expect(plan(found, some).same).toBe(70 + groupsOf(some.requests).length);
  });
  test('keeps what is newer here, and says which', () => {
    const { patients, groups, fromDevice, fromBackup } = plan(found, changed(+400));
    expect([patients, groups, fromBackup]).toEqual([[], [], []]);
    expect(fromDevice).toHaveLength(2);
    expect(fromDevice[0]).toContain('Muñoz');
  });
  test('takes what is newer in the backup, and says which', () => {
    const { patients, groups, fromDevice, fromBackup } = plan(found, changed(-400));
    expect([patients.length, groups.length, fromBackup.length, fromDevice]).toEqual([1, 1, 2, []]);
  });
  test('says nothing about, and never touches, patients that only the device has', () => {
    const one = records(71).patients[70]!;
    const result = plan(found, { patients: [...some.patients, one], requests: some.requests });
    expect(isEmpty(result)).toBe(true);
  });
  test('never moves a prescription to another patient, however new the backup is', () => {
    const { rx, saved } = sample(1, 0);
    const other = toFhir({ ...rx, patientId: sample(2).rx.patientId, patientName: sample(2).rx.patientName }, saved.replace('2026', '2020'));
    const { groups, fromDevice } = plan(found, { patients: some.patients, requests: [...some.requests.filter((r) => groupsOf([r])[0]![0] !== rx.id), ...other.requests] });
    expect(groups).toEqual([]);
    expect(fromDevice).toHaveLength(1);
  });
  test('refuses a prescription that would take a line out of another one', () => {
    const moved = some.requests.map((r) => (r.resourceType === 'MedicationRequest' ? { ...r, groupIdentifier: { ...r.groupIdentifier, value: `x${r.groupIdentifier!.value}` } } : r));
    expect(() => plan(found, { patients: some.patients, requests: moved })).toThrow(/does not fit/);
  });
});

test('a backup changes nothing that was typed, however long or odd, and an export leaves out what FHIR does not allow', () => {
  const { rx, saved } = sample(1);
  const odd = { ...rx, notes: `one\u0000two\u001b\u202e ${'long '.repeat(9000)}`, items: Array.from({ length: 600 }, (_, i) => ({ ...rx.items[0]!, key: `line-${i}` })), tests: [] };
  const { patient, requests } = toFhir(odd, saved);
  const { left, ...good } = readable({ patients: [patient], requests });
  expect(left).toBe(0);
  const back = unpack(pack(good, { signatures: true }));
  expect(back.groups[0]!.requests).toEqual(requests);
  const text = Object.values(unzipSync(pack(good, { signatures: true, forOthers: true }))).map((file) => strFromU8(file)).join('');
  expect(text).toContain('onetwo');
  expect(text).not.toMatch(/\\u00[01]/);
});

test('years of prescriptions with a photo of the signature fit, because the picture is in the file once', () => {
  const png = `${PNG.slice(0, 100)}${random(60_000)}`;
  const all: Records = { patients: [], requests: [] };
  for (let n = 0; n < 3000; n++) {
    const { rx, saved } = sample(n);
    const { patient, requests } = toFhir({ ...rx, signature: { kind: 'picture', png } }, saved);
    all.patients.push(patient);
    all.requests.push(...requests);
  }
  const zip = pack(all, { signatures: true });
  expect(zip.length).toBeLessThan(3e6);
  const { groups } = unpack(zip);
  expect(byId(groups.flatMap(({ requests }) => requests))).toEqual(byId(all.requests));
}, 60_000);

test('what restoring would refuse for its size is not offered as a backup', () => {
  const patients = Array.from({ length: 210 }, (_, i) => ({ ...some.patients[0]!, id: `p${i}`, address: [{ text: 'x'.repeat(1e6) }] }));
  expect(() => pack({ patients, requests: [] }, { signatures: true })).toThrow(/too much/);
  const files = Object.keys(unzipSync(pack({ patients: patients.slice(0, 40), requests: [] }, { signatures: true }))).filter((name) => name.startsWith('Patient'));
  expect(files.length).toBeGreaterThan(2);
}, 60_000);

test('thousands of prescriptions come back', () => {
  const many = records(4000, 2);
  const started = performance.now();
  const zip = pack(many, { signatures: true });
  expect(plan(unpack(zip), EMPTY).added).toEqual({ patients: 4000, groups: groupsOf(many.requests).length });
  console.info(`${groupsOf(many.requests).length} prescriptions: ${(zip.length / 1e6).toFixed(1)} MB, ${Math.round(performance.now() - started)} ms`);
}, 60_000);
