import { readKept } from '../form';
import { vaultState } from '../store/vault';

/** Whether the app has been used on this phone. When that cannot be read, it probably was. */
export async function usedBefore(): Promise<boolean> {
  if (vaultState.get() !== 'none') return true;
  return readKept().then((kept) => kept !== undefined, () => true);
}
