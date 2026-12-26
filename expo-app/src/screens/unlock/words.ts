import { sensorName } from '../../store/keys';

const start = (text: string) => text.replace(/^./, (first) => first.toUpperCase());
/** "Face ID", "your fingerprint": what this device recognises. */
export const words = {
  sensor: sensorName,
  yours: sensorName,
  short: sensorName,
  icon: () => (/face/i.test(sensorName()) ? ('face' as const) : ('lock-open' as const)),
  why: 'Saved patients are encrypted, so that others who use this device cannot read them.',
  loss: () => `${start(sensorName())} is then the only way in. If it stops working, the saved patients are lost: there is no other copy. You can add a passphrase as a backup next, or at any time under Saved.`,
  onlyWay: 'If it stops working, they are lost: there is no other copy. Add a passphrase as a backup.',
  reset:
    'Nobody can open the patients saved here without what locked them. A reset erases every saved patient, prescription and locked away form on this device. The form you are writing stays. This cannot be undone.',
};
export const ASKS_AT_ONCE = true;
export const OFFERS_BACKUP = true;
