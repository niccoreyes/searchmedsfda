/**
 * Key handling. A random 256-bit data key encrypts the records. It is stored only wrapped: AES-GCM
 * under a key derived from the passphrase, and optionally again under a key from a passkey.
 *
 * Passphrase derivation is PBKDF2-HMAC-SHA256 with 600,000 iterations, the current OWASP figure:
 * https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html (read 2026-12-24).
 * OWASP prefers Argon2id, which Web Crypto does not offer across browsers; `kdf` is versioned so that
 * it can be added later.
 */
export const PBKDF2_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;

type Bytes = Uint8Array<ArrayBuffer>;

interface Wrapped {
  iv: Bytes;
  ct: Bytes;
}
interface PassphraseSlot {
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: Bytes;
  current: Wrapped;
  /** The new data key while a rotation is unfinished. */
  pending?: Wrapped;
}
interface PasskeySlot {
  credentialId: Bytes;
  prfSalt: Bytes;
  current: Wrapped;
}
interface Envelope {
  v: 1;
  name: string;
  backend?: string;
  passphrase: PassphraseSlot;
  passkey?: PasskeySlot;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('Wrong passphrase');
    this.name = 'WrongPassphraseError';
  }
}
export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultError';
  }
}

const enc = new TextEncoder();
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

/** Keys derived from one data key. CryptoKeys here cannot be exported. */
export class DataKeys {
  #root: CryptoKey;
  private constructor(root: CryptoKey) {
    this.#root = root;
  }
  static async from(dataKey: Bytes): Promise<DataKeys> {
    return new DataKeys(await crypto.subtle.importKey('raw', dataKey, 'HKDF', false, ['deriveBits', 'deriveKey']));
  }
  #params = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode(info) });
  /** Raw key bytes for SQLite. The caller wipes them. */
  async sqlite(): Promise<Bytes> {
    return new Uint8Array(await crypto.subtle.deriveBits(this.#params('rx-vault/sqlite/v1'), this.#root, 256));
  }
  records = () =>
    crypto.subtle.deriveKey(this.#params('rx-vault/records/v1'), this.#root, { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  index = () =>
    crypto.subtle.deriveKey(
      this.#params('rx-vault/index/v1'),
      this.#root,
      { name: 'HMAC', hash: 'SHA-256', length: 256 },
      false,
      ['sign'],
    );
}

/** Re-encrypts all stored data. Must be safe to run again after an interruption. */
export type Migrate = (from: DataKeys, to: DataKeys) => Promise<void>;

export class Vault {
  #env: Envelope | null;
  #keys: DataKeys[] | null = null;

  private constructor(
    readonly name: string,
    env: Envelope | null,
  ) {
    this.#env = env;
  }

  static async open(name = 'default'): Promise<Vault> {
    return new Vault(name, (await tx('readonly', (s) => s.get(name))) ?? null);
  }

  get state(): 'empty' | 'locked' | 'unlocked' {
    return this.#env ? (this.#keys ? 'unlocked' : 'locked') : 'empty';
  }
  /** True after an interrupted rotation. Call `resumeRotation`. */
  get rotationPending(): boolean {
    return !!this.#env?.passphrase.pending;
  }
  get hasPasskey(): boolean {
    return !!this.#env?.passkey;
  }
  get backend(): string | undefined {
    return this.#env?.backend;
  }

  /** Remembers which storage holds the data, so another one is never opened silently. */
  async setBackend(backend: string): Promise<void> {
    await this.#update((env) => ({ ...env, backend }));
  }

  /** Keys to try in order; two only while a rotation is unfinished. */
  get dataKeys(): DataKeys[] {
    if (!this.#keys) throw new VaultError('The vault is locked');
    return this.#keys;
  }
  /** For `HandoffOptions.keys`: fresh copies, or null while locked. */
  sqliteKeys = async (): Promise<Bytes[] | null> => (this.#keys ? Promise.all(this.#keys.map((k) => k.sqlite())) : null);

  async create(passphrase: string): Promise<void> {
    checkPassphrase(passphrase);
    const dataKey = random(32);
    const env: Envelope = { v: 1, name: this.name, passphrase: await newSlot(this.name, passphrase, dataKey) };
    // `add` fails if another tab created the vault first, so its key is never overwritten.
    await tx('readwrite', (s) => s.add(env, this.name)).catch(() => {
      throw new VaultError('A vault already exists here');
    });
    this.#env = env;
    this.#keys = [await DataKeys.from(dataKey)];
    dataKey.fill(0);
  }

  async unlock(passphrase: string): Promise<void> {
    await this.#refresh();
    const { current, pending } = await this.#unwrap(passphrase);
    const keys = [await DataKeys.from(current)];
    if (pending) keys.push(await DataKeys.from(pending));
    current.fill(0);
    pending?.fill(0);
    this.#keys = keys;
  }

  /** Forgets the keys. Also lock the storage worker (`KeyChannel.lock`) or close the store. */
  lock(): void {
    this.#keys = null;
  }

  /** Rewraps the same data key. No record is rewritten. */
  async changePassphrase(oldPassphrase: string, newPassphrase: string): Promise<void> {
    checkPassphrase(newPassphrase);
    await this.#refresh();
    const seen = this.#env!.passphrase;
    const { current, pending } = await this.#unwrap(oldPassphrase);
    const slot = await newSlot(this.name, newPassphrase, current, pending);
    current.fill(0);
    pending?.fill(0);
    await this.#update((env) => {
      checkUnchanged(env.passphrase, seen);
      return { ...env, passphrase: slot };
    });
  }

  /**
   * Replaces the data key and re-encrypts everything. Use after a suspected leak: a copied old
   * envelope still opens with the old passphrase until the data key itself changes. The passkey slot
   * is dropped and must be added again. No other tab may be using the data.
   */
  async rotateDataKey(passphrase: string, migrate: Migrate): Promise<void> {
    await this.#refresh();
    if (this.rotationPending) return this.resumeRotation(passphrase, migrate);
    const slot = this.#env!.passphrase;
    const { current, kek } = await this.#unwrap(passphrase);
    current.fill(0);
    const fresh = random(32);
    const pending = await wrap(kek, fresh, aad(this.name, 'passphrase', slot));
    fresh.fill(0);
    // Stored before any data changes, so a crash can never leave data without its key.
    await this.#update((env) => {
      checkUnchanged(env.passphrase, slot);
      return { ...env, passphrase: { ...env.passphrase, pending } };
    });
    await this.resumeRotation(passphrase, migrate);
  }

  async resumeRotation(passphrase: string, migrate: Migrate): Promise<void> {
    await this.unlock(passphrase);
    if (!this.rotationPending) return;
    const [from, to] = this.dataKeys;
    const seen = this.#env!.passphrase;
    await migrate(from!, to!);
    await this.#update((env) => {
      checkUnchanged(env.passphrase, seen);
      const { pending, ...slot } = env.passphrase;
      const { passkey: _dropped, ...rest } = env;
      return { ...rest, passphrase: { ...slot, current: pending! } };
    });
    this.#keys = [to!];
  }

  /** Forgotten passphrase: there is no recovery. Deletes the wrapped keys, which makes the data unreadable. */
  async destroy(): Promise<void> {
    await tx('readwrite', (s) => s.delete(this.name));
    this.#env = null;
    this.#keys = null;
  }

  /** Optional addition to the passphrase, never a replacement. Needs a passkey with the PRF extension. */
  async addPasskey(passphrase: string, user: { name: string; displayName: string }): Promise<void> {
    await this.#refresh();
    if (this.rotationPending) throw new VaultError('Finish the key rotation first');
    const seen = this.#env!.passphrase;
    const { current } = await this.#unwrap(passphrase);
    try {
      const prfSalt = random(32);
      const created = (await navigator.credentials.create({
        publicKey: {
          challenge: random(32),
          rp: { name: 'Encrypted patient storage' },
          user: { id: random(16), ...user },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' },
          extensions: { prf: {} },
        },
      })) as PublicKeyCredential | null;
      if (!created?.getClientExtensionResults().prf?.enabled) {
        throw new VaultError('This passkey cannot unlock storage (no PRF support)');
      }
      const credentialId = new Uint8Array(created.rawId);
      const kek = await passkeyKek(credentialId, prfSalt);
      const slot = { credentialId, prfSalt };
      const wrapped = await wrap(kek, current, aad(this.name, 'passkey', slot));
      await this.#update((env) => {
        checkUnchanged(env.passphrase, seen);
        return { ...env, passkey: { ...slot, current: wrapped } };
      });
    } finally {
      current.fill(0);
    }
  }

  async unlockWithPasskey(): Promise<void> {
    await this.#refresh();
    const slot = this.#env!.passkey;
    if (!slot) throw new VaultError('No passkey was added');
    if (this.rotationPending) throw new VaultError('Unlock with the passphrase to finish the key rotation');
    const dataKey = await unwrap(await passkeyKek(slot.credentialId, slot.prfSalt), slot.current, aad(this.name, 'passkey', slot));
    this.#keys = [await DataKeys.from(dataKey)];
    dataKey.fill(0);
  }

  async #refresh(): Promise<void> {
    this.#env = (await tx('readonly', (s) => s.get(this.name))) ?? null;
    if (!this.#env) throw new VaultError('No vault here: it was never created, or the browser cleared it');
  }

  async #unwrap(passphrase: string): Promise<{ current: Bytes; pending?: Bytes; kek: CryptoKey }> {
    const slot = this.#env!.passphrase;
    const kek = await passphraseKek(passphrase, slot);
    const data = aad(this.name, 'passphrase', slot);
    const current = await unwrap(kek, slot.current, data);
    const pending = slot.pending && (await unwrap(kek, slot.pending, data));
    return { current, kek, ...(pending && { pending }) };
  }

  /** Read-modify-write in one IndexedDB transaction, so a crash leaves the old or the new envelope. */
  async #update(change: (env: Envelope) => Envelope): Promise<void> {
    let failed: unknown;
    const db = await openDb();
    try {
      this.#env = await new Promise<Envelope>((resolve, reject) => {
        const t = db.transaction('vaults', 'readwrite', { durability: 'strict' });
        const store = t.objectStore('vaults');
        let next: Envelope;
        const get = store.get(this.name);
        get.onsuccess = () => {
          try {
            if (!get.result) throw new VaultError('No vault here');
            next = change(get.result);
            store.put(next, this.name);
          } catch (e) {
            failed = e;
            t.abort();
          }
        };
        t.oncomplete = () => resolve(next);
        t.onabort = () => reject(failed ?? t.error);
      });
    } finally {
      db.close();
    }
  }
}

function checkPassphrase(p: string) {
  if ([...p].length < MIN_PASSPHRASE_LENGTH) {
    throw new VaultError(`Use a passphrase of at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
}

async function newSlot(name: string, passphrase: string, dataKey: Bytes, pendingKey?: Bytes): Promise<PassphraseSlot> {
  const params = { kdf: 'PBKDF2-SHA256' as const, iterations: PBKDF2_ITERATIONS, salt: random(16) };
  const kek = await passphraseKek(passphrase, params);
  const data = aad(name, 'passphrase', params);
  return {
    ...params,
    current: await wrap(kek, dataKey, data),
    ...(pendingKey && { pending: await wrap(kek, pendingKey, data) }),
  };
}

async function passphraseKek(passphrase: string, p: Pick<PassphraseSlot, 'kdf' | 'iterations' | 'salt'>): Promise<CryptoKey> {
  // NFKC so the same passphrase typed on another keyboard gives the same bytes.
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt: p.salt, iterations: p.iterations };
  return crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function passkeyKek(credentialId: Bytes, prfSalt: Bytes): Promise<CryptoKey> {
  const got = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: credentialId }],
      userVerification: 'required',
      extensions: { prf: { eval: { first: prfSalt } } },
    },
  })) as PublicKeyCredential | null;
  const secret = got?.getClientExtensionResults().prf?.results?.first;
  if (!secret) throw new VaultError('The passkey gave no unlock secret');
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('rx-vault/passkey/v1') };
  return crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** Binds a wrapped key to its vault, slot and derivation settings, so none can be swapped or weakened. */
function aad(name: string, slot: string, p: { salt?: Bytes; iterations?: number; prfSalt?: Bytes; credentialId?: Bytes }): Bytes {
  const hex = (b?: Bytes) => (b ? Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('') : '');
  return enc.encode(JSON.stringify(['rx-vault', 1, name, slot, p.iterations ?? 0, hex(p.salt ?? p.prfSalt), hex(p.credentialId)]));
}

async function wrap(kek: CryptoKey, key: Bytes, additionalData: Bytes): Promise<Wrapped> {
  const iv = random(12);
  return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, kek, key)) };
}
async function unwrap(kek: CryptoKey, w: Wrapped, additionalData: Bytes): Promise<Bytes> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.iv, additionalData }, kek, w.ct));
  } catch {
    throw new WrongPassphraseError();
  }
}
/** Another tab may have changed the passphrase or data key since we read them. Never overwrite that. */
function checkUnchanged(now: PassphraseSlot, seen: PassphraseSlot) {
  const print = (s: PassphraseSlot) => [s.salt, s.current.iv, s.pending?.iv ?? []].map((b) => b.join()).join('|');
  if (print(now) !== print(seen)) throw new VaultError('The keys were changed in another tab');
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open('rx-vault', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('vaults');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction('vaults', mode, { durability: 'strict' });
      const request = run(t.objectStore('vaults'));
      t.oncomplete = () => resolve(request.result);
      t.onabort = () => reject(t.error ?? request.error);
    });
  } finally {
    db.close();
  }
}
