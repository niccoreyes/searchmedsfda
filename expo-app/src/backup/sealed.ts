import { BackupTrouble, DAMAGED, TOO_MUCH } from './bulk';
import { gcmOpen, gcmSeal, randomBytes, stretch, unwrapKey, wrapKey } from './crypto';

/**
 * A backup file is a JWE in its compact form (RFC 7516), so other tools can open it with the passphrase:
 * PBKDF2-HMAC-SHA256 makes a key from the passphrase, that key wraps a random one (AES key wrap), and the
 * random one encrypts the ZIP with AES-256-GCM. The header names each step and its settings, and is itself
 * covered by the encryption, so none can be changed unnoticed.
 */
type Bytes = Uint8Array<ArrayBuffer>;
const ALG = 'PBES2-HS256+A128KW';
const ENC = 'A256GCM';
const KIND = 'rx-builder-backup';
const VERSION = 1;
const ROUNDS = 600_000;
/** More would only keep the phone busy; fewer were never written. */
const LEAST_ROUNDS = 100_000;
const MOST_ROUNDS = 5_000_000;
export const MOST_BYTES = 100e6;

interface Header {
  alg: string;
  enc: string;
  p2s: string;
  p2c: number;
  cty: string;
  kind: string;
  version: number;
  /** When it was made, so that it can be shown before the passphrase is typed. */
  made: string;
}

const encoder = new TextEncoder();
const DIGITS = encoder.encode('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_');
const VALUES = new Uint8Array(128).fill(255);
DIGITS.forEach((digit, value) => (VALUES[digit] = value));
const DOT = 46;

function encode(from: Uint8Array): Bytes {
  const to = new Uint8Array(Math.ceil((from.length * 4) / 3));
  let at = 0;
  for (let i = 0; i < from.length; i += 3) {
    const [a, b = 0, c = 0] = [from[i]!, from[i + 1], from[i + 2]];
    to[at++] = DIGITS[a >> 2]!;
    to[at++] = DIGITS[((a & 3) << 4) | (b >> 4)]!;
    if (i + 1 < from.length) to[at++] = DIGITS[((b & 15) << 2) | (c >> 6)]!;
    if (i + 2 < from.length) to[at++] = DIGITS[c & 63]!;
  }
  return to;
}
function decode(from: Uint8Array): Bytes {
  if (from.length % 4 === 1) throw new BackupTrouble(DAMAGED);
  const to = new Uint8Array(Math.floor((from.length * 3) / 4));
  let [at, bits, held] = [0, 0, 0];
  for (let i = 0; i < from.length; i++) {
    const value = VALUES[from[i]!] ?? 255;
    if (value === 255) throw new BackupTrouble(DAMAGED);
    held = ((held << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      to[at++] = (held >> bits) & 255;
    }
  }
  return to;
}
function join(parts: Uint8Array[]): Bytes {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, -1));
  let at = 0;
  for (const part of parts) {
    if (at) all[at++] = DOT;
    all.set(part, at);
    at += part.length;
  }
  return all;
}
const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);

/** The same letters typed on another keyboard can be other bytes until they are normalised. */
const keyFor = (passphrase: string, salt: Uint8Array, rounds: number) =>
  // RFC 7518, 4.8.1.1: the salt begins with the name of the method.
  stretch(passphrase.normalize('NFKC'), Uint8Array.of(...encoder.encode(ALG), 0, ...salt), rounds);

export async function seal(content: Bytes, passphrase: string, made = new Date().toISOString()): Promise<Bytes> {
  const [salt, key] = [randomBytes(16), randomBytes(32)];
  const header: Header = { alg: ALG, enc: ENC, p2s: ascii(encode(salt)), p2c: ROUNDS, cty: 'application/zip', kind: KIND, version: VERSION, made };
  const head = encode(encoder.encode(JSON.stringify(header)));
  const wrapped = await wrapKey(await keyFor(passphrase, salt, ROUNDS), key);
  const { iv, data, tag } = await gcmSeal(key, content, ascii(head));
  const file = join([head, encode(wrapped), encode(iv), encode(data), encode(tag)]);
  if (file.length > MOST_BYTES) throw new BackupTrouble(TOO_MUCH);
  return file;
}

export interface SealedBackup {
  made: string;
  open(passphrase: string): Promise<Bytes>;
}

const NOT_OURS = 'This is not a backup from Rx Builder. Nothing was changed.';

/** Reads the outside only. `open` rejects with `wrongPassphrase` or a `BackupTrouble`. */
export function readSealed(file: Uint8Array): SealedBackup {
  if (file.length > MOST_BYTES) throw new BackupTrouble('This file is too large to be a backup from Rx Builder. Nothing was changed.');
  const end = file.subarray(0, 4000).indexOf(DOT);
  let header: Header;
  try {
    header = JSON.parse(ascii(decode(file.subarray(0, end)))) as Header;
  } catch {
    throw new BackupTrouble(NOT_OURS);
  }
  if (end < 1 || header?.kind !== KIND) throw new BackupTrouble(NOT_OURS);
  if (header.version !== VERSION) throw new BackupTrouble('This backup was made by a newer version of Rx Builder. Update the app, then try again.');
  const { alg, enc, p2s, p2c, made } = header;
  if (alg !== ALG || enc !== ENC || !Number.isInteger(p2c) || p2c < LEAST_ROUNDS || p2c > MOST_ROUNDS || typeof p2s !== 'string' || typeof made !== 'string' || Number.isNaN(Date.parse(made))) {
    throw new BackupTrouble(DAMAGED);
  }
  const parts: Uint8Array[] = [];
  for (let from = end + 1; ; ) {
    const dot = file.indexOf(DOT, from);
    parts.push(file.subarray(from, dot < 0 ? undefined : dot));
    if (dot < 0 || parts.length > 4) break;
    from = dot + 1;
  }
  if (parts.length !== 4) throw new BackupTrouble(DAMAGED);
  return {
    made,
    async open(passphrase) {
      const [wrapped, iv, data, tag] = parts.map(decode) as [Bytes, Bytes, Bytes, Bytes];
      if (wrapped.length !== 40 || iv.length !== 12 || tag.length !== 16) throw new BackupTrouble(DAMAGED);
      const outer = await keyFor(passphrase, decode(encoder.encode(p2s)), p2c);
      const key = await unwrapKey(outer, wrapped).catch(() => undefined);
      if (!key) throw new WrongBackupPassphrase('That passphrase does not open this backup. Nothing was changed.');
      return gcmOpen(key, { iv, data, tag }, ascii(file.subarray(0, end))).catch(() => {
        throw new BackupTrouble(DAMAGED);
      });
    },
  };
}
export class WrongBackupPassphrase extends Error {}
