import { PermissionsAndroid, Platform } from 'react-native';

import { device } from '../store/device';

/** What the phone does for the reminder. */
export const phone = {
  reminderState: () => device.reminderState(),
  planReminder: device.planReminder,
  plannedReminder: () => device.plannedReminder(),
  cancelReminder: () => device.cancelReminder(),
  /** The phone's own question. */
  ask: async (): Promise<boolean> =>
    Platform.OS === 'android' ? (await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS')) === 'granted' : (await device.askForReminder?.()) === true,
  tapped: () => device.reminderTapped(),
};
