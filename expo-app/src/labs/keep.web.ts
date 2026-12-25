const KEY = 'rx-expo-lab-preferences';

export const readKept = (): string | undefined => localStorage.getItem(KEY) ?? undefined;
export const writeKept = (text: string) => localStorage.setItem(KEY, text);
