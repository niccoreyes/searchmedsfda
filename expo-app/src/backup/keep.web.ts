const KEY = 'rx-expo-backup';

export const readKept = (): string | undefined => localStorage.getItem(KEY) ?? undefined;
export const writeKept = (text: string) => localStorage.setItem(KEY, text);
