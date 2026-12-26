/** @jest-environment node */
import * as mockCrypto from 'node:crypto';

import * as bulk from '../../src/backup/bulk';
import * as phone from '../../src/backup/sealed';
import { toFhir } from '../../src/fhir/map';
import { sample } from '../samples';

/** Backups of phones and of browsers open each other: one side uses the phone's functions, the other the browser's. */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(mockCrypto.randomBytes(n)) }));
jest.mock('expo-modules-core', () => {
  const kw = (key: Uint8Array) => ['id-aes128-wrap', key, Buffer.alloc(8, 0xa6)] as const;
  const local = {
    stretch: async (words: string, salt: Uint8Array, rounds: number) => new Uint8Array(mockCrypto.pbkdf2Sync(words, salt, rounds, 32, 'sha256')),
    wrap: async (key: Uint8Array, inner: Uint8Array) => {
      const cipher = mockCrypto.createCipheriv(...kw(key));
      return new Uint8Array(Buffer.concat([cipher.update(inner), cipher.final()]));
    },
    unwrap: async (key: Uint8Array, wrapped: Uint8Array) => {
      const cipher = mockCrypto.createDecipheriv(...kw(key));
      return new Uint8Array(Buffer.concat([cipher.update(wrapped), cipher.final()]));
    },
    seal: async (key: Uint8Array, data: Uint8Array, context: string) => {
      const iv = mockCrypto.randomBytes(12);
      const cipher = mockCrypto.createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
      return new Uint8Array(Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]));
    },
    unseal: async (key: Uint8Array, all: Uint8Array, context: string) => {
      const cipher = mockCrypto.createDecipheriv('aes-256-gcm', key, all.slice(0, 12)).setAAD(Buffer.from(context));
      cipher.setAuthTag(all.slice(-16));
      return new Uint8Array(Buffer.concat([cipher.update(all.slice(12, -16)), cipher.final()]));
    },
  };
  return { requireNativeModule: () => local };
});

const resources = [0, 1, 2, 3, 4].map((n) => toFhir(sample(n).rx, sample(n).saved));
const zip = bulk.pack({ patients: resources.map(({ patient }) => patient), requests: resources.flatMap(({ requests }) => requests) }, { signatures: true });

let browser: typeof phone;
beforeAll(() => {
  jest.isolateModules(() => {
    jest.doMock('../../src/backup/crypto', () => jest.requireActual('../../src/backup/crypto.web'));
    browser = require('../../src/backup/sealed') as typeof phone;
  });
});

test.each([
  ['a phone', 'a browser', () => [phone, browser]],
  ['a browser', 'a phone', () => [browser, phone]],
  ['a phone', 'another phone', () => [phone, phone]],
])('what %s backs up, %s restores', async (_, __, sides) => {
  const [from, to] = sides() as [typeof phone, typeof phone];
  const file = await from.seal(zip, 'Niña walks four dogs');
  expect(Buffer.from(await to.readSealed(file).open('Niña walks four dogs')).equals(Buffer.from(zip))).toBe(true);
  await expect(to.readSealed(file).open('Nina walks four dogs')).rejects.toThrow(/does not open/);
  file[file.length - 30] = file[file.length - 30] === 65 ? 66 : 65;
  await expect(to.readSealed(file).open('Niña walks four dogs')).rejects.toThrow(/damaged/);
});
