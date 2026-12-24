/**
 * On phones the system keeps the key and the device's own lock guards it, so there is nothing to
 * ask. `unlock.web.tsx` is what browsers show.
 */
export type Purpose = 'save' | 'open';

/** Resolves to whether saved patients can be used now. */
export const askToUnlock = async (_purpose: Purpose): Promise<boolean> => true;
export const askAboutPassphrase = async (): Promise<void> => {};

export const UnlockHost = () => null;
export const LockButton = () => null;
/** Unfinished forms that were locked away. */
export const FormsAway = () => null;
export const PassphraseButton = () => null;
