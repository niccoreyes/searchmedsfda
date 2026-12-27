import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto';

/** The address of the live site turned around, as RFC 8252 asks of an app's own addresses. */
export const redirectAddress = () => 'com.niccoreyes.rxbuilder:/ehr';

export const randomBytes = (length: number) => getRandomBytes(length);

export const sha256 = async (text: string) => new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, new TextEncoder().encode(text)));

export const SILENT = 'Check the address and the connection.';

export const REGISTER = 'sent back to';
