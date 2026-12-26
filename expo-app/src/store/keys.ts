import { getRandomBytes } from 'expo-crypto';

import { newId } from '../ids';
import { codeOf, device } from './device';

/**
 * How saved patients are encrypted on phones. A random data key opens them; it is kept only behind the
 * phone's own check of a face or fingerprint, or wrapped under a key made from the passphrase, or both.
 * `keys.web.ts` does the same in browsers.
 */
type Bytes = Uint8Array<ArrayBuffer>;

/** PBKDF2-HMAC-SHA256 at the count recommended on 2026-12-25 by OWASP, as in browsers. */
const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 10;

/** All that is stored about the keys, with bytes in hexadecimal. It opens nothing by itself. */
export interface Envelope {
  version: 1;
  id: string;
  passphrase?: { iterations: number; salt: string; dataKey: string };
  /** `strict`: a face or fingerprint added later does not open it. Only with a passphrase, or that person would lose everything. */
  passkey?: { secret: string; strict: boolean };
  /** Lets a locked app put a form away that only the unlocked app can read. */
  formPublicKey: string;
  formPrivateKey: string;
}

/** What the unlocked app holds, in memory only. */
export interface Keys {
  records: string;
  forms: Bytes;
}

export class WrongPassphrase extends Error {}
/** The phone gives the key out no more, most often because a face or fingerprint was added. */
export class SensorChanged extends Error {}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Bytes => Uint8Array.from(text.match(/../g) ?? [], (pair) => parseInt(pair, 16));
/** What a ciphertext is for. With anything else it does not open, so nothing can be swapped or moved. */
const context = (...parts: (string | number)[]) => JSON.stringify(['rx-builder', 1, ...parts]);

const NAMES = { face: 'Face ID', touch: 'Touch ID', fingerprint: 'your fingerprint', 'face unlock': 'your face', either: 'your face or fingerprint', none: 'your face or fingerprint' };
export const sensorName = () => NAMES[device.biometrics()];
export const passkeysCanUnlock = async () => device.biometrics() !== 'none';

const passphraseKey = (passphrase: string, { salt, iterations }: { salt: string; iterations: number }) =>
  // The same letters typed on another keyboard can be other bytes until they are normalised.
  device.stretch(passphrase.normalize('NFKC'), unhex(salt), iterations);

async function passphraseSlot(id: string, passphrase: string, dataKey: Bytes): Promise<Envelope['passphrase'] & object> {
  const slot = { iterations: ITERATIONS, salt: hex(getRandomBytes(16)) };
  return { ...slot, dataKey: hex(await device.seal(await passphraseKey(passphrase, slot), dataKey, context(id, 'passphrase', slot.iterations, slot.salt))) };
}

async function askSensor(secret: string): Promise<Bytes> {
  try {
    return await device.takeSecret(secret, 'Unlock saved patients');
  } catch (error) {
    const name = sensorName();
    switch (codeOf(error)) {
      case 'ERR_GONE':
        throw new SensorChanged(`${name === 'Face ID' ? 'Face ID' : name === 'Touch ID' ? 'Touch ID' : 'The way this device recognises you'} was set up again.`);
      case 'ERR_CANCELLED':
        // Nothing to say: whoever pressed Cancel knows.
        throw new Error('');
      case 'ERR_LOCKED_OUT':
        throw new Error('Too many tries. Lock and unlock the device itself, then try again.');
      case 'ERR_UNAVAILABLE':
        throw new Error(`The device cannot check ${name} for Rx Builder. See in its Settings whether that is set up and allowed.`);
      default:
        throw new Error('Not recognised. Try again.');
    }
  }
}

/** Kept under a new name first, so that a failure halfway leaves the earlier one. */
export async function sensorSlot(dataKey: Bytes, strict: boolean): Promise<Envelope['passkey'] & object> {
  const secret = `saved-patients-${newId()}`;
  await device.putSecret(secret, dataKey, strict).catch(() => {
    throw new Error(`${sensorName()} could not be set up. Use a passphrase.`.replace(/^./, (first) => first.toUpperCase()));
  });
  return { secret, strict };
}
/** Asks once, to be sure that it opens again. */
async function provenSlot(dataKey: Bytes, strict: boolean) {
  const slot = await sensorSlot(dataKey, strict);
  try {
    if (hex(await askSensor(slot.secret)) !== hex(dataKey)) throw new Error('The device kept another key. Use a passphrase.');
    return slot;
  } catch (error) {
    await device.removeSecret(slot.secret);
    throw error;
  }
}

/** Without a passphrase only a face or fingerprint opens it. */
export async function createEnvelope(passphrase?: string): Promise<{ envelope: Envelope; keys: Keys }> {
  const id = newId();
  const dataKey = Uint8Array.from(getRandomBytes(32));
  const [publicKey, privateKey] = await device.newPair();
  try {
    const envelope: Envelope = {
      version: 1,
      id,
      ...(passphrase === undefined ? { passkey: await provenSlot(dataKey, false) } : { passphrase: await passphraseSlot(id, passphrase, dataKey) }),
      formPublicKey: hex(publicKey),
      formPrivateKey: hex(await device.seal(device.derive(dataKey, 'form key'), privateKey, context(id, 'form key'))),
    };
    return { envelope, keys: await keysFrom(dataKey, envelope) };
  } finally {
    dataKey.fill(0);
    privateKey.fill(0);
  }
}

async function keysFrom(dataKey: Bytes, { id, formPrivateKey }: Envelope): Promise<Keys> {
  return {
    records: hex(device.derive(dataKey, 'records')),
    forms: await device.unseal(device.derive(dataKey, 'form key'), unhex(formPrivateKey), context(id, 'form key')),
  };
}

/** Hands the bare data key to `work`, and wipes it afterwards. Without a passphrase the face or fingerprint is asked. */
async function withDataKey<T>({ id, passphrase: words, passkey }: Envelope, passphrase: string | undefined, work: (dataKey: Bytes) => Promise<T>): Promise<T> {
  let dataKey: Bytes;
  if (passphrase !== undefined && words) {
    dataKey = await device.unseal(await passphraseKey(passphrase, words), unhex(words.dataKey), context(id, 'passphrase', words.iterations, words.salt)).catch((error: unknown) => {
      throw codeOf(error) === 'ERR_WRONG_KEY' ? new WrongPassphrase() : error;
    });
  } else {
    if (!passkey) throw new WrongPassphrase();
    dataKey = await askSensor(passkey.secret);
  }
  try {
    return await work(dataKey);
  } finally {
    dataKey.fill(0);
  }
}

export const openWithPassphrase = (envelope: Envelope, passphrase: string) => withDataKey(envelope, passphrase, (dataKey) => keysFrom(dataKey, envelope));
export const openWithPasskey = (envelope: Envelope) => withDataKey(envelope, undefined, (dataKey) => keysFrom(dataKey, envelope));

/** From the first passphrase on, a face or fingerprint added later opens nothing until the passphrase was typed. */
export const withNewPassphrase = (envelope: Envelope, current: string | undefined, next: string): Promise<Envelope> =>
  withDataKey(envelope, current, async (dataKey) => ({
    ...envelope,
    passphrase: await passphraseSlot(envelope.id, next, dataKey),
    ...(envelope.passkey && !envelope.passkey.strict && { passkey: await sensorSlot(dataKey, true) }),
  }));
export const withPasskey = (envelope: Envelope, passphrase: string): Promise<Envelope> =>
  withDataKey(envelope, passphrase, async (dataKey) => ({ ...envelope, passkey: await provenSlot(dataKey, true) }));
/** After the passphrase was typed, the faces and fingerprints of now open it again. */
export const withSensorAgain = (envelope: Envelope, passphrase: string): Promise<Envelope> =>
  withDataKey(envelope, passphrase, async (dataKey) => ({ ...envelope, passkey: await sensorSlot(dataKey, true) }));

/** Needs no unlocked keys. */
export const sealForm = async ({ id, formPublicKey }: Envelope, form: unknown): Promise<string> =>
  hex(await device.sealFor(unhex(formPublicKey), encoder.encode(JSON.stringify(form)), context(id, 'form')));
export const openForm = async <T>({ id }: Envelope, keys: Keys, sealed: string): Promise<T> =>
  JSON.parse(decoder.decode(await device.unsealWith(keys.forms, unhex(sealed), context(id, 'form')))) as T;
