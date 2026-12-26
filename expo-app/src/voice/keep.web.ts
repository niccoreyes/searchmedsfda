const KEY = 'rx-expo-voice-names';

export const readKept = (): string | undefined => localStorage.getItem(KEY) ?? undefined;
export const writeKept = (text: string) => localStorage.setItem(KEY, text);
