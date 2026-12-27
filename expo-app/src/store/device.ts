import { requireNativeModule } from 'expo-modules-core';

import type { AgeAnswer } from '../age/answer';

type Bytes = Uint8Array<ArrayBuffer>;

/** `modules/local-only`: what the phone itself does for saved patients. Everything secret passes through it. */
interface Device {
  keepOutOfBackups(folder: string): void;
  /** What is set on the phone, such as PH and Asia/Manila. The region is empty when there is none. */
  country(): { region: string; zone: string };
  biometrics(): 'face' | 'touch' | 'fingerprint' | 'face unlock' | 'either' | 'none';
  /** `strict` ends with the faces and fingerprints of today: one added later cannot open it. */
  putSecret(name: string, secret: Bytes, strict: boolean): Promise<void>;
  /** The Keychain or Keystore gives it out only after a face or fingerprint was recognised. */
  takeSecret(name: string, reason: string): Promise<Bytes>;
  removeSecret(name: string): Promise<void>;
  /** PBKDF2-HMAC-SHA256. */
  stretch(passphrase: string, salt: Bytes, iterations: number): Promise<Bytes>;
  /** HKDF-SHA256. */
  derive(key: Bytes, purpose: string): Bytes;
  /** AES-256-GCM with a new random nonce. It opens only with the same context. */
  seal(key: Bytes, data: Bytes, context: string): Promise<Bytes>;
  unseal(key: Bytes, sealed: Bytes, context: string): Promise<Bytes>;
  /** AES key wrap (RFC 3394). `unwrap` rejects with any other key. */
  wrap(key: Bytes, inner: Bytes): Promise<Bytes>;
  unwrap(key: Bytes, wrapped: Bytes): Promise<Bytes>;
  /** A public and a private key on P-256. */
  newPair(): Promise<[Bytes, Bytes]>;
  sealFor(publicKey: Bytes, data: Bytes, context: string): Promise<Bytes>;
  unsealWith(privateKey: Bytes, sealed: Bytes, context: string): Promise<Bytes>;
  /** The reminder to support the app, see `src/support/notice.ts`. */
  reminderState(): Promise<'ask' | 'on' | 'off' | 'none'>;
  /** iPhone only. Android's question comes with React Native. */
  askForReminder?(): Promise<boolean>;
  /** One at a time: a new one takes the place of the last. */
  planReminder(day: string, hour: number, title: string, text: string): Promise<void>;
  /** The day it is planned for, until it was shown. */
  plannedReminder(): Promise<string | null>;
  cancelReminder(): void;
  /** True once after the app was opened with it. */
  reminderTapped(): boolean;
  /** Whether a law where the person is wants apps to ask for the age range. */
  ageNeeded(): Promise<boolean>;
  /** Asks the App Store or Google Play, which may first ask the person. */
  ageRange(): Promise<AgeAnswer>;
  /** Asks where the file should go. False when no place was chosen; the app then keeps nothing of it. */
  saveFile(name: string, content: Bytes, type: string): Promise<boolean>;
  /** Shows the app again after it was away. Called at the start too: from then on the list of open apps shows no patient. */
  uncover(): Promise<void>;
  closeQuestions(): Promise<void>;
}

export const device = requireNativeModule<Device>('LocalOnly');
export const codeOf = (error: unknown) => (error as { code?: string } | null)?.code;
