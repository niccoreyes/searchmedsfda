import { readKept } from '../form';

/** Whether the app has been used on this phone. When that cannot be read, it probably was. */
export async function usedBefore(): Promise<boolean> {
  return readKept().then((kept) => kept !== undefined, () => true);
}
