import { readKept } from '../form';

/** Whether the app, or the one before it, was used in this browser. Whoever comes from a record system or for another screen came for that. */
export async function usedBefore(): Promise<boolean> {
  if (location.hash || location.search || location.pathname !== '/') return true;
  try {
    if (['rxBuilderSave_v2', 'rxSignatureData', 'rx-expo-voice-names'].some((key) => localStorage.getItem(key) !== null)) return true;
    return (await readKept()) !== undefined;
  } catch {
    return true;
  }
}
