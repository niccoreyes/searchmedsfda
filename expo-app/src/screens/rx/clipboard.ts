import { setStringAsync } from 'expo-clipboard';

/** Rejects when nothing was copied. */
export async function copyText(text: string): Promise<void> {
  if (!(await setStringAsync(text))) throw new Error('Copy failed');
}
