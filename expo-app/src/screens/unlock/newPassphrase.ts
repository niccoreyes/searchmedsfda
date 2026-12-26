import { MIN_PASSPHRASE } from '../../store/keys';

/** Why a new passphrase cannot be used yet, for each of its two fields. */
export function checkNew(first: string, again: string): { first?: string; again?: string } {
  const missing = MIN_PASSPHRASE - [...first].length;
  if (missing > 0) return { first: `Use at least ${MIN_PASSPHRASE} characters: ${missing} more.` };
  if (first !== again) return { again: 'The two do not match.' };
  return {};
}

export const NEW_HINT = `At least ${MIN_PASSPHRASE} characters. Four unrelated words are easy to remember and hard to guess.`;
