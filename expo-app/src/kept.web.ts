const key = (name: string) => `rx-expo-${name}`;

export function readNote(name: string): string | undefined {
  try {
    return localStorage.getItem(key(name)) ?? undefined;
  } catch {
    return undefined;
  }
}
export function writeNote(name: string, text: string) {
  try {
    localStorage.setItem(key(name), text);
  } catch {
    // Then it is asked or shown once more.
  }
}
