import { File, Paths } from 'expo-file-system';

const file = (name: string) => new File(Paths.document, `${name}.txt`);

/** Small notes of the app itself, such as whether the tour was seen. Never anything about a patient. */
export function readNote(name: string): string | undefined {
  try {
    return file(name).exists ? file(name).textSync() : undefined;
  } catch {
    return undefined;
  }
}
export function writeNote(name: string, text: string) {
  try {
    file(name).writeSync(text);
  } catch {
    // Then it is asked or shown once more.
  }
}
