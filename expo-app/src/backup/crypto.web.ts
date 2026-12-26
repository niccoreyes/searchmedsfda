type Bytes = Uint8Array<ArrayBuffer>;
export interface Sealed {
  iv: Bytes;
  data: Bytes;
  tag: Bytes;
}
const { subtle } = crypto;
const encoder = new TextEncoder();
const TAG = 16;

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

/** PBKDF2-HMAC-SHA256, 16 bytes. */
export async function stretch(passphrase: string, salt: Bytes, iterations: number): Promise<Bytes> {
  const typed = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, typed, 128));
}
const aes = (key: Bytes, usage: KeyUsage) => subtle.importKey('raw', key, 'AES-GCM', true, [usage]);
const outer = (key: Bytes, usage: KeyUsage) => subtle.importKey('raw', key, 'AES-KW', false, [usage]);

export const wrapKey = async (key: Bytes, inner: Bytes): Promise<Bytes> =>
  new Uint8Array(await subtle.wrapKey('raw', await aes(inner, 'encrypt'), await outer(key, 'wrapKey'), 'AES-KW'));
export async function unwrapKey(key: Bytes, wrapped: Bytes): Promise<Bytes> {
  const inner = await subtle.unwrapKey('raw', wrapped, await outer(key, 'unwrapKey'), 'AES-KW', 'AES-GCM', true, ['decrypt']);
  return new Uint8Array(await subtle.exportKey('raw', inner));
}

export async function gcmSeal(key: Bytes, content: Bytes, context: string): Promise<Sealed> {
  const iv = randomBytes(12);
  const all = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, await aes(key, 'encrypt'), content));
  return { iv, data: all.subarray(0, -TAG), tag: all.subarray(-TAG) };
}
export async function gcmOpen(key: Bytes, { iv, data, tag }: Sealed, context: string): Promise<Bytes> {
  const all = new Uint8Array(data.length + TAG);
  all.set(data);
  all.set(tag, data.length);
  return new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, await aes(key, 'decrypt'), all));
}
