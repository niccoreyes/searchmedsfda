/**
 * How saved patients are encrypted. A random data key encrypts them; it is stored only wrapped, under
 * a key made from the passphrase, under one from a passkey (Face ID, Touch ID or fingerprint), or both.
 */
export type Bytes = Uint8Array<ArrayBuffer>;

/**
 * PBKDF2-HMAC-SHA256 at the count recommended on 2026-12-25 by
 * https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html.
 * Browsers do not all offer Argon2id, which it prefers.
 */
export const ITERATIONS = 600_000;
export const MIN_PASSPHRASE = 10;

export interface Sealed {
  iv: Bytes;
  data: Bytes;
}

interface PassphraseSlot {
  iterations: number;
  salt: Bytes;
  dataKey: Sealed;
}

interface PasskeySlot {
  credentialId: Bytes;
  salt: Bytes;
  dataKey: Sealed;
}

/** All that is stored about the keys: at least one slot. Without the passphrase or passkey it opens nothing. */
export interface Envelope {
  version: 1;
  id: string;
  passphrase?: PassphraseSlot;
  passkey?: PasskeySlot;
  /** Lets a locked app put a form away that only the unlocked app can read. */
  formPublicKey: Bytes;
  formPrivateKey: Sealed;
}

/** What the unlocked app holds, in memory only. None of these can be exported. */
export interface Keys {
  records: CryptoKey;
  names: CryptoKey;
  forms: CryptoKey;
}

/** A form encrypted to `formPublicKey`. */
export interface SealedForm extends Sealed {
  sender: Bytes;
}

export class WrongPassphrase extends Error {}
/** Only phones can tell. */
export class SensorChanged extends Error {}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const random = (length: number): Bytes => crypto.getRandomValues(new Uint8Array(length));
const hex = (bytes: Bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** The context of a ciphertext. Decrypting with any other fails, so nothing can be swapped or moved. */
const context = (...parts: (string | number)[]): Bytes => encoder.encode(JSON.stringify(['rx-builder', 1, ...parts]));

/** Encrypts with AES-256-GCM. Every call uses a new random nonce. */
async function seal(key: CryptoKey, data: Bytes, additionalData: Bytes): Promise<Sealed> {
  const iv = random(12);
  return { iv, data: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, data)) };
}

const unseal = async (key: CryptoKey, { iv, data }: Sealed, additionalData: Bytes): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData }, key, data));

const hkdf = (purpose: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: context(purpose) });
const aesFrom = (secret: CryptoKey, purpose: string, usages: KeyUsage[]) =>
  crypto.subtle.deriveKey(hkdf(purpose), secret, { name: 'AES-GCM', length: 256 }, false, usages);

async function passphraseKey(passphrase: string, { salt, iterations }: Pick<PassphraseSlot, 'salt' | 'iterations'>) {
  // The same letters typed on another keyboard can be other bytes until they are normalised.
  const typed = await crypto.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, typed, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt', 'unwrapKey'],
  );
}

const passphraseContext = (id: string, slot: Pick<PassphraseSlot, 'salt' | 'iterations'>) => context(id, 'passphrase', slot.iterations, hex(slot.salt));
const passkeyContext = (id: string, slot: Pick<PasskeySlot, 'salt' | 'credentialId'>) => context(id, 'passkey', hex(slot.credentialId), hex(slot.salt));

async function passphraseSlot(id: string, passphrase: string, dataKey: Bytes): Promise<PassphraseSlot> {
  const slot = { iterations: ITERATIONS, salt: random(16) };
  return { ...slot, dataKey: await seal(await passphraseKey(passphrase, slot), dataKey, passphraseContext(id, slot)) };
}

/** Without a passphrase only the passkey made here opens it. */
export async function createEnvelope(passphrase?: string): Promise<{ envelope: Envelope; keys: Keys }> {
  const id = crypto.randomUUID();
  const dataKey = random(32);
  const forms = (await crypto.subtle.generateKey(CURVE, true, ['deriveBits'])) as CryptoKeyPair;
  const privateKey = new Uint8Array(await crypto.subtle.exportKey('pkcs8', forms.privateKey));
  try {
    const root = await crypto.subtle.importKey('raw', dataKey, 'HKDF', false, ['deriveKey']);
    const envelope: Envelope = {
      version: 1,
      id,
      ...(passphrase === undefined ? { passkey: await passkeySlot(id, dataKey) } : { passphrase: await passphraseSlot(id, passphrase, dataKey) }),
      formPublicKey: new Uint8Array(await crypto.subtle.exportKey('raw', forms.publicKey)),
      formPrivateKey: await seal(await aesFrom(root, 'form key', ['encrypt']), privateKey, context(id, 'form key')),
    };
    return { envelope, keys: await keysFrom(root, envelope) };
  } finally {
    dataKey.fill(0);
    privateKey.fill(0);
  }
}

/** Turns the wrapped data key into the working keys, without its bytes ever reaching a script. */
async function open(envelope: Envelope, wrapping: CryptoKey, dataKey: Sealed, additionalData: Bytes): Promise<Keys> {
  const root = await crypto.subtle
    .unwrapKey('raw', dataKey.data, wrapping, { name: 'AES-GCM', iv: dataKey.iv, additionalData }, 'HKDF', false, ['deriveKey'])
    .catch(() => {
      throw new WrongPassphrase();
    });
  return keysFrom(root, envelope);
}

async function keysFrom(root: CryptoKey, envelope: Envelope): Promise<Keys> {
  const { iv, data } = envelope.formPrivateKey;
  return {
    records: await aesFrom(root, 'records', ['encrypt', 'decrypt']),
    names: await crypto.subtle.deriveKey(hkdf('names'), root, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
    forms: await crypto.subtle.unwrapKey(
      'pkcs8', data, await aesFrom(root, 'form key', ['unwrapKey']), { name: 'AES-GCM', iv, additionalData: context(envelope.id, 'form key') }, CURVE, false, ['deriveBits'],
    ),
  };
}

export async function openWithPassphrase(envelope: Envelope, passphrase: string): Promise<Keys> {
  const slot = envelope.passphrase;
  if (!slot) throw new Error('No passphrase is set here. Use Face ID, Touch ID or fingerprint.');
  return open(envelope, await passphraseKey(passphrase, slot), slot.dataKey, passphraseContext(envelope.id, slot));
}

/**
 * Hands the bare data key to `work`, to wrap it again, and wipes it afterwards. Without a passphrase
 * the passkey is asked.
 */
async function withDataKey<T>(envelope: Envelope, passphrase: string | undefined, work: (dataKey: Bytes) => Promise<T>): Promise<T> {
  const { id, passphrase: words, passkey } = envelope;
  let dataKey: Bytes;
  if (passphrase !== undefined && words) {
    dataKey = await unseal(await passphraseKey(passphrase, words), words.dataKey, passphraseContext(id, words)).catch(() => {
      throw new WrongPassphrase();
    });
  } else {
    if (!passkey) throw new WrongPassphrase();
    dataKey = await unseal(await askPasskey(passkey), passkey.dataKey, passkeyContext(id, passkey));
  }
  try {
    return await work(dataKey);
  } finally {
    dataKey.fill(0);
  }
}

/** `current` is left out when it is forgotten or was never set: the passkey then answers for the doctor. */
export const withNewPassphrase = (envelope: Envelope, current: string | undefined, next: string): Promise<Envelope> =>
  withDataKey(envelope, current, async (dataKey) => ({ ...envelope, passphrase: await passphraseSlot(envelope.id, next, dataKey) }));

/** Passkeys can unlock only where the browser offers the WebAuthn PRF extension. */
export async function passkeysCanUnlock(): Promise<boolean> {
  try {
    // Not in TypeScript's own list yet for every browser, and missing in older ones.
    const can = await (PublicKeyCredential as { getClientCapabilities?: () => Promise<Record<string, boolean>> }).getClientCapabilities?.();
    return Boolean(can?.['extension:prf'] && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  } catch {
    return false;
  }
}

const passkeyWrap = async (secret: BufferSource) =>
  aesFrom(await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']), 'passkey', ['encrypt', 'decrypt', 'unwrapKey']);

const prfOf = (credential: Credential | null) => (credential as PublicKeyCredential | null)?.getClientExtensionResults().prf;

async function askPasskey({ credentialId, salt }: Pick<PasskeySlot, 'credentialId' | 'salt'>): Promise<CryptoKey> {
  const credential = await navigator.credentials.get({
    publicKey: {
      // No server checks the answer: the secret it returns is what opens the data key.
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: credentialId, transports: ['internal'] }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: salt } } },
    },
  });
  const secret = prfOf(credential)?.results?.first;
  if (!secret) throw new Error('This passkey cannot unlock saved patients.');
  return passkeyWrap(secret);
}

async function passkeySlot(id: string, dataKey: Bytes): Promise<PasskeySlot> {
  const salt = random(32);
  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: 'Rx Builder' },
      user: { id: random(16), name: 'Saved patients', displayName: 'Saved patients' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      extensions: { prf: { eval: { first: salt } } },
    },
  })) as PublicKeyCredential | null;
  const prf = prfOf(credential);
  if (!credential || !prf?.enabled) throw new Error('This device’s passkeys cannot unlock saved patients. Use a passphrase.');
  const slot = { credentialId: new Uint8Array(credential.rawId), salt };
  // Some devices give the secret at once; others need to be asked a second time.
  const wrapping = prf.results?.first ? await passkeyWrap(prf.results.first) : await askPasskey(slot);
  return { ...slot, dataKey: await seal(wrapping, dataKey, passkeyContext(id, slot)) };
}

export const withPasskey = (envelope: Envelope, passphrase: string): Promise<Envelope> =>
  withDataKey(envelope, passphrase, async (dataKey) => ({ ...envelope, passkey: await passkeySlot(envelope.id, dataKey) }));

export async function openWithPasskey(envelope: Envelope): Promise<Keys> {
  const slot = envelope.passkey;
  if (!slot) throw new Error('No passkey is set up here. Use the passphrase.');
  return open(envelope, await askPasskey(slot), slot.dataKey, passkeyContext(envelope.id, slot));
}

/** A stand-in for an identifier, so that not even random ones are stored readable. */
export const nameOf = async (keys: Keys, kind: string, id: string): Promise<Bytes> =>
  new Uint8Array(await crypto.subtle.sign('HMAC', keys.names, context(kind, id)));

/** `place` is where the record is stored. It is checked when reading, so records cannot trade places. */
export const sealRecord = (keys: Keys, value: unknown, ...place: (string | Bytes)[]): Promise<Sealed> =>
  seal(keys.records, encoder.encode(JSON.stringify(value)), placeOf(place));
export const openRecord = async <T>(keys: Keys, sealed: Sealed, ...place: (string | Bytes)[]): Promise<T> =>
  JSON.parse(decoder.decode(await unseal(keys.records, sealed, placeOf(place)))) as T;
const placeOf = (place: (string | Bytes)[]) => context('record', ...place.map((part) => (typeof part === 'string' ? part : hex(part))));

/** The key both sides of a sealed form arrive at: one from its throwaway key, one from the private key. */
async function formKey(privateKey: CryptoKey, publicKey: Bytes, sender: Bytes, receiver: Bytes, usage: KeyUsage) {
  const other = await crypto.subtle.importKey('raw', publicKey, CURVE, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: other }, privateKey, 256);
  return aesFrom(await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']), `form ${hex(sender)} ${hex(receiver)}`, [usage]);
}

/** Needs no unlocked keys. */
export async function sealForm({ id, formPublicKey }: Envelope, form: unknown): Promise<SealedForm> {
  const once = (await crypto.subtle.generateKey(CURVE, false, ['deriveBits'])) as CryptoKeyPair;
  const sender = new Uint8Array(await crypto.subtle.exportKey('raw', once.publicKey));
  const key = await formKey(once.privateKey, formPublicKey, sender, formPublicKey, 'encrypt');
  return { sender, ...(await seal(key, encoder.encode(JSON.stringify(form)), context(id, 'form'))) };
}

export async function openForm<T>({ id, formPublicKey }: Envelope, keys: Keys, sealed: SealedForm): Promise<T> {
  const key = await formKey(keys.forms, sealed.sender, sealed.sender, formPublicKey, 'decrypt');
  return JSON.parse(decoder.decode(await unseal(key, sealed, context(id, 'form')))) as T;
}
