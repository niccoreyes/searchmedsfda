import type { Done } from '../../src/prescription';
import * as mockCrypto from 'node:crypto';
import { DatabaseSync as MockDatabase } from 'node:sqlite';
import { fromKept } from '../../src/store/keptForm';

/** The lock of phones with the phone itself played by this file: what must hold when it refuses, or the app is closed halfway. */

const mockPhone = {
  /** The Keychain or Keystore. */
  secrets: new Map<string, { secret: Uint8Array; strict: boolean }>(),
  sensor: 'face',
  answer: 'yes' as 'yes' | 'ERR_CANCELLED',
  /** Files, by name, with the key each was made with. */
  files: new Map<string, { db: MockDatabase; key?: string }>(),
  keychain: new Map<string, string>(),
  /** Stops the app at the first statement that contains this. */
  dieAt: '',
};

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (name: string) => mockPhone.keychain.get(name) ?? null,
  setItemAsync: async (name: string, value: string) => void mockPhone.keychain.set(name, value),
}));
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(mockCrypto.randomBytes(n)),
  getRandomBytesAsync: async (n: number) => new Uint8Array(mockCrypto.randomBytes(n)),
  randomUUID: () => mockCrypto.randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: async (_: string, text: string) => mockCrypto.createHmac('sha256', '').update(text).digest('hex'),
}));
jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/tmp',
  deleteDatabaseAsync: async (name: string) => void mockPhone.files.delete(name),
  openDatabaseAsync: async (name: string) => {
    if (!mockPhone.files.has(name)) mockPhone.files.set(name, { db: new MockDatabase(':memory:') });
    const file = mockPhone.files.get(name)!;
    let open = false;
    const check = (sql: string) => {
      if (mockPhone.dieAt && sql.includes(mockPhone.dieAt)) throw new Error('killed');
      if (!open) throw new Error('file is not a database');
    };
    return {
      getFirstAsync: async (sql: string, ...values: string[]) => (sql === 'PRAGMA cipher_version' ? { cipher_version: '4' } : (check(sql), (file.db.prepare(sql).get(...values) as object | undefined) ?? null)),
      getAllAsync: async (sql: string, ...values: string[]) => (check(sql), file.db.prepare(sql).all(...values)),
      runAsync: async (sql: string, ...values: string[]) => (check(sql), file.db.prepare(sql).run(...values)),
      execAsync: async (sql: string) => {
        const key = /PRAGMA key = "(.*)"/.exec(sql)?.[1];
        if (key) return void (open = (file.key ??= key) === key);
        check(sql);
        if (!sql.includes('VACUUM')) file.db.exec(sql);
      },
      async withTransactionAsync(work: () => Promise<void>) {
        file.db.exec('BEGIN');
        await new Promise((resolve) => setTimeout(resolve, 1));
        try {
          await work();
          file.db.exec('COMMIT');
        } catch (error) {
          file.db.exec('ROLLBACK');
          throw error;
        }
      },
      closeAsync: async () => void (open = false),
    };
  },
}));
jest.mock('expo-file-system', () => ({
  File: class {
    exists: boolean;
    constructor(_: string, name: string) {
      this.exists = mockPhone.files.has(name);
    }
  },
}));
jest.mock('expo-modules-core', () => {
  const trouble = (code: string) => Object.assign(new Error(code), { code });
  const seal = (key: Uint8Array, data: Uint8Array, context: string) => {
    const iv = mockCrypto.randomBytes(12);
    const cipher = mockCrypto.createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
    return new Uint8Array(Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]));
  };
  const unseal = (key: Uint8Array, sealed: Uint8Array, context: string) => {
    try {
      const cipher = mockCrypto.createDecipheriv('aes-256-gcm', key, sealed.slice(0, 12)).setAAD(Buffer.from(context));
      cipher.setAuthTag(sealed.slice(-16));
      return new Uint8Array(Buffer.concat([cipher.update(sealed.slice(12, -16)), cipher.final()]));
    } catch {
      throw trouble('ERR_WRONG_KEY');
    }
  };
  const pair = () => mockCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256', publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } });
  const shared = (mine: Uint8Array, theirs: Uint8Array) =>
    mockCrypto.diffieHellman({ privateKey: mockCrypto.createPrivateKey({ key: Buffer.from(mine), type: 'pkcs8', format: 'der' }), publicKey: mockCrypto.createPublicKey({ key: Buffer.from(theirs), type: 'spki', format: 'der' }) });
  const local = {
    keepOutOfBackups: () => {},
    biometrics: () => mockPhone.sensor,
    putSecret: async (name: string, secret: Uint8Array, strict: boolean) => void mockPhone.secrets.set(name, { secret: secret.slice(), strict }),
    takeSecret: async (name: string) => {
      if (mockPhone.answer !== 'yes') throw trouble(mockPhone.answer);
      const found = mockPhone.secrets.get(name);
      if (!found) throw trouble('ERR_GONE');
      return found.secret.slice();
    },
    removeSecret: async (name: string) => void mockPhone.secrets.delete(name),
    stretch: async (words: string, salt: Uint8Array, _: number) => new Uint8Array(mockCrypto.pbkdf2Sync(words, salt, 1, 32, 'sha256')),
    derive: (key: Uint8Array, purpose: string) => new Uint8Array(mockCrypto.hkdfSync('sha256', key, new Uint8Array(32), purpose, 32)),
    seal: async (key: Uint8Array, data: Uint8Array, context: string) => seal(key, data, context),
    unseal: async (key: Uint8Array, sealed: Uint8Array, context: string) => unseal(key, sealed, context),
    newPair: async () => {
      const { publicKey, privateKey } = pair();
      return [new Uint8Array(publicKey), new Uint8Array(privateKey)];
    },
    sealFor: async (to: Uint8Array, data: Uint8Array, context: string) => {
      const once = pair();
      return new Uint8Array(Buffer.concat([Uint8Array.of(once.publicKey.length), once.publicKey, seal(shared(once.privateKey, to), data, context)]));
    },
    unsealWith: async (mine: Uint8Array, sealed: Uint8Array, context: string) => unseal(shared(mine, sealed.slice(1, 1 + sealed[0]!)), sealed.slice(1 + sealed[0]!), context),
  };
  return { requireNativeModule: () => local };
});

const PASSPHRASE = 'correct horse battery';
const patient = (id: string, name: string, lastUpdated = '2026-12-26') => ({ resourceType: 'Patient' as const, id, name: [{ text: name }], meta: { lastUpdated } });
const resources = (id: string, name: string) => ({ patient: patient(id, name), requests: [] }) as never;

/** The app as it is after being opened: nothing in memory. */
function start() {
  jest.resetModules();
  mockPhone.dieAt = '';
  return {
    vault: require('../../src/store/vault') as typeof import('../../src/store/vault'),
    store: (require('../../src/store/store') as typeof import('../../src/store/store')).store,
    putDraftAway: (require('../../src/store/store') as typeof import('../../src/store/store')).putDraftAway,
    database: require('../../src/store/database') as typeof import('../../src/store/database'),
    keys: require('../../src/store/keys') as typeof import('../../src/store/keys'),
  };
}
const names = async ({ store }: ReturnType<typeof start>) => (await store.patients()).patients.map(({ name }) => name?.[0]?.text).sort();
/** Everything the phone would give up without a face or passphrase: every file whose key is not behind the lock. */
const readable = () => {
  const device = [...mockPhone.files].find(([name]) => name.startsWith('rx-'))![1].db;
  return JSON.stringify(['patient', 'medication_request', 'draft', 'lock', 'form'].map((table) => device.prepare(`SELECT * FROM ${table}`).all()));
};

beforeEach(() => {
  mockPhone.secrets.clear();
  mockPhone.files.clear();
  mockPhone.keychain.clear();
  Object.assign(mockPhone, { sensor: 'face', answer: 'yes', dieAt: '' });
});

test('a face sets the lock up, and opens it after the app was closed', async () => {
  let app = start();
  await expect(app.store.save(resources('p1', 'Maria Santos'))).rejects.toThrow('locked');
  await app.vault.setUp();
  await app.store.save(resources('p1', 'Maria Santos'));
  await app.vault.lock();
  expect(app.vault.vaultState.get()).toBe('locked');
  await expect(app.store.patients()).rejects.toThrow('locked');
  expect(readable()).not.toContain('Maria');

  app = start();
  expect(await app.vault.refresh()).toBe('locked');
  await expect(app.store.patients()).rejects.toThrow('locked');
  mockPhone.answer = 'ERR_CANCELLED';
  await expect(app.vault.unlockWithPasskey()).rejects.toThrow();
  expect(app.vault.vaultState.get()).toBe('locked');
  mockPhone.answer = 'yes';
  await app.vault.unlockWithPasskey();
  expect(await names(app)).toEqual(['Maria Santos']);
});

test('a refused face sets nothing up and leaves no secret behind', async () => {
  const { vault } = start();
  mockPhone.answer = 'ERR_CANCELLED';
  await expect(vault.setUp()).rejects.toThrow();
  expect(await vault.refresh()).toBe('none');
  expect(mockPhone.secrets.size).toBe(0);
});

test('without a face or fingerprint the passphrase is the lock', async () => {
  mockPhone.sensor = 'none';
  let app = start();
  await app.vault.setUp('contraseña larga');
  await app.store.save(resources('p1', 'Maria Santos'));
  app = start();
  await expect(app.vault.unlock('contrasena larga')).rejects.toBeInstanceOf(app.keys.WrongPassphrase);
  expect(app.vault.vaultState.get()).toBe('locked');
  await app.vault.unlock('contraseña larga'.normalize('NFD'));
  expect(await names(app)).toEqual(['Maria Santos']);
  await app.vault.changePassphrase('contraseña larga', PASSPHRASE);
  app = start();
  await expect(app.vault.unlock('contraseña larga')).rejects.toBeInstanceOf(app.keys.WrongPassphrase);
  await app.vault.unlock(PASSPHRASE);
});

test('a face added later opens nothing until the passphrase was typed, and only then again', async () => {
  let app = start();
  await app.vault.setUp();
  // Alone, it has to outlive a new face, or every record would be lost.
  expect([...mockPhone.secrets.values()].map(({ strict }) => strict)).toEqual([false]);
  await app.store.save(resources('p1', 'Maria Santos'));
  await app.vault.changePassphrase(undefined, PASSPHRASE);
  expect([...mockPhone.secrets.values()].map(({ strict }) => strict)).toEqual([true]);
  // What the phone does when a face is added.
  mockPhone.secrets.clear();
  app = start();
  await app.vault.refresh();
  await expect(app.vault.unlockWithPasskey()).rejects.toBeInstanceOf(app.keys.SensorChanged);
  await app.vault.unlock(PASSPHRASE);
  expect(await names(app)).toEqual(['Maria Santos']);
  app = start();
  await app.vault.unlockWithPasskey();
  expect(await names(app)).toEqual(['Maria Santos']);
});

test('a passphrase that could not be written changes nothing', async () => {
  let app = start();
  await app.vault.setUp();
  mockPhone.dieAt = 'REPLACE INTO lock';
  await expect(app.vault.changePassphrase(undefined, PASSPHRASE)).rejects.toThrow('killed');
  app = start();
  await app.vault.unlockWithPasskey();
  expect(app.vault.vaultInfo.get()).toMatchObject({ passphrase: false, passkey: true });
});

const rx = (patientName: string) => ({ ...(require('../../src/prescription') as typeof import('../../src/prescription')).blankPrescription(() => 'id'), doctorName: 'Ana Cruz, MD', patientName, day: '2026-12-26' });

test('the unfinished form is sealed while it is written, and waits behind the lock at the next start', async () => {
  let app = start();
  await app.store.writeDraft({ rx: rx('Maria Santos'), changed: 1 });
  // Before there is a lock the form just comes back.
  app = start();
  expect((await app.store.readDraft())!.rx.patientName).toBe('Maria Santos');
  await app.vault.setUp();
  await app.store.writeDraft({ rx: rx('Maria Santos'), changed: 2 });
  expect(readable()).not.toContain('Maria');
  expect(readable()).toContain('Ana Cruz');
  expect((await app.store.readDraft())!.rx).toMatchObject({ patientName: 'Maria Santos', doctorName: 'Ana Cruz, MD' });

  app = start();
  await app.vault.refresh();
  await app.putDraftAway();
  expect((await app.store.readDraft())!.rx).toMatchObject({ patientName: '', doctorName: 'Ana Cruz, MD' });
  expect(app.vault.vaultInfo.get().forms).toBe(1);
  await expect(app.vault.formsPutAway()).rejects.toThrow('locked');
  // Another form can be put away without unlocking.
  await app.vault.putFormsAway([{ patientName: 'Jose Rizal' }]);
  await app.vault.unlockWithPasskey();
  // The second one is as an earlier version kept it.
  const forms = await app.vault.formsPutAway<Parameters<typeof fromKept>[0]>();
  expect(forms[0]!.form).toHaveProperty('resourceType', 'Bundle');
  expect(forms.map(({ form }) => fromKept(form).patientName)).toEqual(['Maria Santos', 'Jose Rizal']);
  await app.vault.forgetForms(forms.map(({ key }) => key));
  expect(app.vault.vaultInfo.get().forms).toBe(0);
});

test('at the next start a finished form is gone, and one that was only printed waits without a reminder', async () => {
  const items = [{ key: 'k', reg: '', generic: 'Zinc oxide', brand: '', strength: '', form: '', quantity: '', sig: '' }];
  const cases: [Done, number][] = [[{ filed: true }, 0], [{ pages: ['rx'] }, 1]];
  for (const [done, forms] of cases) {
    let app = start();
    if ((await app.vault.refresh()) === 'none') await app.vault.setUp();
    await app.store.writeDraft({ rx: { ...rx('Maria Santos'), items, done }, changed: 1 });
    app = start();
    await app.vault.refresh();
    await app.putDraftAway();
    expect(app.vault.vaultInfo.get().forms).toBe(forms);
    expect((await app.store.readDraft())!.rx.patientName).toBe('');
  }
});

describe('patients of the first trial versions', () => {
  beforeEach(async () => {
    const { database } = start();
    const db = await database.deviceFile();
    for (const [id, name] of [['p1', 'Maria Santos'], ['p2', 'José Peña']]) {
      await db.runAsync('INSERT INTO patient VALUES (?, ?, ?)', id!, '2026-12-01', JSON.stringify(patient(id!, name!)));
      await db.runAsync('INSERT INTO medication_request VALUES (?, ?, ?, ?)', `r-${id}`, `Patient/${id}`, 'g', JSON.stringify({ id: `r-${id}` }));
    }
  });

  test('move behind the lock when it is set up', async () => {
    const app = start();
    await app.vault.refresh();
    expect(await app.vault.mustSetUp()).toBe(true);
    await app.vault.setUp();
    expect(await names(app)).toEqual(['José Peña', 'Maria Santos']);
    expect((await app.store.requestsFor('p2')).map(({ id }) => id)).toEqual(['r-p2']);
    expect(readable()).not.toMatch(/Maria|Pe/);
  });

  test.each(['INSERT OR IGNORE INTO medication_request', 'SELECT id FROM patient', 'DELETE FROM medication_request; DELETE'])('none is lost when the app is closed at “%s”', async (moment) => {
    let app = start();
    mockPhone.dieAt = moment;
    await expect(app.vault.setUp()).rejects.toThrow('killed');
    app = start();
    await app.vault.unlockWithPasskey();
    expect(await names(app)).toEqual(['José Peña', 'Maria Santos']);
    expect(readable()).not.toMatch(/Maria|Pe/);
  });

  test('one saved since then is newer and stays', async () => {
    let app = start();
    mockPhone.dieAt = 'DELETE FROM medication_request; DELETE';
    await expect(app.vault.setUp()).rejects.toThrow('killed');
    mockPhone.dieAt = '';
    await app.store.save(resources('p1', 'Maria Santos-Cruz'));
    app = start();
    await app.vault.unlockWithPasskey();
    expect(await names(app)).toEqual(['José Peña', 'Maria Santos-Cruz']);
  });
});

describe('the file of the very first trial version', () => {
  const EARLIER = 'rx-expo-fhir.db';
  /** What that version left: one file, with its key in the Keychain or Keystore. */
  const leave = (key = 'ab'.repeat(32)) => {
    mockPhone.keychain.set('rx-expo-database-key', 'ab'.repeat(32));
    const db = new MockDatabase(':memory:');
    db.exec('CREATE TABLE patient (id TEXT PRIMARY KEY, updated TEXT, resource TEXT NOT NULL); CREATE TABLE medication_request (id TEXT PRIMARY KEY, subject TEXT, grouping TEXT, resource TEXT NOT NULL); CREATE TABLE draft (id INTEGER PRIMARY KEY, body TEXT NOT NULL);');
    db.prepare('INSERT INTO patient VALUES (?, ?, ?)').run('p1', '2026-12-01', JSON.stringify(patient('p1', 'Maria Santos')));
    db.prepare('INSERT INTO medication_request VALUES (?, ?, ?, ?)').run('r1', 'Patient/p1', 'g', JSON.stringify({ id: 'r1' }));
    db.prepare('INSERT INTO draft VALUES (1, ?)').run(JSON.stringify({ rx: rx('José Peña'), changed: 1 }));
    mockPhone.files.set(EARLIER, { db, key: `x'${key}'` });
  };
  test('is brought over with the unfinished form, and is gone after', async () => {
    leave();
    const app = start();
    await app.vault.refresh();
    expect((await app.store.readDraft())!.rx.patientName).toBe('José Peña');
    expect(await app.vault.mustSetUp()).toBe(true);
    expect(mockPhone.files.has(EARLIER)).toBe(false);
    await app.vault.setUp();
    expect(await names(app)).toEqual(['Maria Santos']);
    expect((await app.store.requestsFor('p1')).map(({ id }) => id)).toEqual(['r1']);
    expect(readable()).not.toContain('Maria');
  });
  test.each(['INSERT OR IGNORE INTO patient', 'SELECT id FROM medication_request', 'INSERT OR IGNORE INTO draft', 'DELETE FROM draft;'])('loses nothing when stopped at “%s”', async (moment) => {
    leave();
    let app = start();
    mockPhone.dieAt = moment;
    await app.vault.refresh().catch(() => {});
    expect(mockPhone.files.has(EARLIER)).toBe(true);
    app = start();
    await app.vault.refresh();
    expect((await app.store.readDraft())!.rx.patientName).toBe('José Peña');
    await app.vault.setUp();
    expect(await names(app)).toEqual(['Maria Santos']);
  });
  test('brings back nothing that was deleted since, when the file could not be emptied', async () => {
    leave();
    let app = start();
    mockPhone.dieAt = 'DELETE FROM draft;';
    await app.vault.refresh();
    mockPhone.dieAt = '';
    await app.vault.setUp();
    await app.store.deletePatients(['p1']);
    app = start();
    await app.vault.refresh();
    expect(mockPhone.files.has(EARLIER)).toBe(false);
    await app.vault.unlockWithPasskey();
    expect(await names(app)).toEqual([]);
  });
  test('of another phone, whose key is not here, stops nothing', async () => {
    leave('cd'.repeat(32));
    const app = start();
    await app.vault.setUp();
    expect(await names(app)).toEqual([]);
  });
});

test('two saves at once do not get into each other', async () => {
  const app = start();
  await app.vault.setUp();
  // It cannot be written, which is found out once its transaction is open.
  const bad = { patient: { ...patient('p1', 'Maria Santos'), extension: [1n] }, requests: [] } as never;
  const outcomes = await Promise.allSettled([app.store.save(bad), app.store.save(resources('p2', 'José Peña')), app.store.patients(), app.store.deletePatients(['p9']), app.store.save(resources('p3', 'Ana Reyes'))]);
  expect(outcomes.map(({ status }) => status)).toEqual(['rejected', 'fulfilled', 'fulfilled', 'fulfilled', 'fulfilled']);
  expect(await names(app)).toEqual(['Ana Reyes', 'José Peña']);
});

test('what was planned for one state is not written over another', async () => {
  const app = start();
  await app.vault.setUp();
  await app.store.save(resources('p1', 'Maria Santos'));
  const { seen, patients } = await app.store.everything();
  expect(patients).toHaveLength(1);
  const late = [patient('p1', 'Maria of the backup')];
  await app.store.save(resources('p1', 'Maria Cruz'));
  await expect(app.store.putAll(late, [], seen)).rejects.toThrow();
  expect(await names(app)).toEqual(['Maria Cruz']);
  await app.store.putAll(late, [], (await app.store.everything()).seen);
  expect(await names(app)).toEqual(['Maria of the backup']);
});

test('erasing leaves no patient, form or secret', async () => {
  const app = start();
  await app.vault.setUp();
  await app.store.save(resources('p1', 'Maria Santos'));
  await app.vault.putFormsAway([{ patientName: 'Jose Rizal' }]);
  await app.vault.lock();
  await app.vault.erase();
  expect(app.vault.vaultState.get()).toBe('none');
  expect([mockPhone.secrets.size, [...mockPhone.files.keys()].filter((name) => name.startsWith('saved-')).length, app.vault.vaultInfo.get().forms]).toEqual([0, 0, 0]);
  await app.vault.setUp();
  expect(await names(app)).toEqual([]);
});

test('a save that has begun is finished before the lock closes', async () => {
  const app = start();
  await app.vault.setUp();
  const saving = app.store.save(resources('p1', 'Maria Santos'));
  await Promise.all([app.vault.lock(), saving]);
  await app.vault.unlockWithPasskey();
  expect(await names(app)).toEqual(['Maria Santos']);
});

test('deletes the chosen patients with their prescriptions, and no others', async () => {
  const app = start();
  await app.vault.setUp();
  for (const [id, name] of [['p1', 'Maria Santos'], ['p2', 'José Peña'], ['p3', 'Ana Reyes']] as const)
    await app.store.save({ patient: patient(id, name), requests: [{ resourceType: 'ServiceRequest', id: `r-${id}`, status: 'active', intent: 'order', requisition: { value: `g-${id}` }, subject: { reference: `Patient/${id}` } }] } as never);
  expect(await app.store.requests()).toHaveLength(3);
  await app.store.deletePatients(['p1', 'p3']);
  expect(await names(app)).toEqual(['José Peña']);
  expect(await app.store.requestsFor('p1')).toEqual([]);
  expect((await app.store.requests()).map(({ id }) => id)).toEqual(['r-p2']);
});
