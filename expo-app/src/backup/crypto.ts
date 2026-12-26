import { getRandomBytes } from 'expo-crypto';

import { device } from '../store/device';
import type { Sealed } from './crypto.web';

type Bytes = Uint8Array<ArrayBuffer>;
const [IV, TAG] = [12, 16];

export const randomBytes = (n: number) => getRandomBytes(n) as Bytes;
/** The first 16 bytes are the same whether 16 or 32 are asked for. */
export const stretch = async (passphrase: string, salt: Bytes, iterations: number): Promise<Bytes> => (await device.stretch(passphrase, salt, iterations)).slice(0, 16);
export const wrapKey = (key: Bytes, inner: Bytes) => device.wrap(key, inner);
export const unwrapKey = (key: Bytes, wrapped: Bytes) => device.unwrap(key, wrapped);

export async function gcmSeal(key: Bytes, content: Bytes, context: string): Promise<Sealed> {
  const all = await device.seal(key, content, context);
  return { iv: all.slice(0, IV), data: all.subarray(IV, -TAG), tag: all.slice(-TAG) };
}
export function gcmOpen(key: Bytes, { iv, data, tag }: Sealed, context: string): Promise<Bytes> {
  const all = new Uint8Array(IV + data.length + TAG);
  all.set(iv);
  all.set(data, IV);
  all.set(tag, IV + data.length);
  return device.unseal(key, all, context);
}
