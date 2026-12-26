/** Browsers do not say what the device recognises. */
export const words = {
  sensor: () => 'Face ID, Touch ID or fingerprint',
  yours: () => 'Face ID, Touch ID or your fingerprint',
  short: () => 'Face ID or fingerprint',
  icon: () => 'face' as const,
  why: 'Saved patients are encrypted, so that others who use this browser cannot read them.',
  loss: () => 'If this device loses its passkey, the saved patients are lost too. You can add a passphrase as a backup at any time, under Saved.',
  onlyWay: 'Add a passphrase as a backup, in case this device loses its passkey.',
  reset:
    'Nobody can open the patients saved here without what locked them. A reset erases every saved patient, prescription and locked away form in this browser. The form you are writing stays. This cannot be undone.',
};
/** Whether the device is asked as soon as the question opens. Browsers want a press first. */
export const ASKS_AT_ONCE = false;
/** Whether a passphrase is offered right after setting up without one. */
export const OFFERS_BACKUP = false;
