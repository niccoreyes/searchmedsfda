import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { device } from '../store/device';
import type { Question } from './confirm.types';

/**
 * Asks before something that cannot be undone, and resolves to the answer.
 * iPhone shows an action sheet, Android a dialog.
 */
export function confirm({ title, message, confirm: action }: Question): Promise<boolean> {
  return new Promise((resolve) => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title, ...(message && { message }), options: [action, 'Cancel'], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
        (index) => resolve(index === 0),
      );
    } else {
      Alert.alert(
        title,
        message,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: action, style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    }
  });
}

/** Takes an open question off the screen, as Cancel does, also one of the system such as where a backup should go. */
export async function dismissQuestion(): Promise<void> {
  if (Platform.OS === 'ios') ActionSheetIOS.dismissActionSheet();
  await device.closeQuestions().catch(() => {});
}

/** Only browsers need a place in the page for the question. */
export const ConfirmHost = () => null;
