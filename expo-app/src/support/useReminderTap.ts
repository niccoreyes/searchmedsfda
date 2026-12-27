import { useEffect } from 'react';
import { AppState } from 'react-native';

import { phone } from './phone';
import { donations } from './support';

/** Goes to the card in About when the app was opened with the reminder. */
export function useReminderTap(open: () => void) {
  useEffect(() => {
    if (!donations) return;
    const look = () => void (phone.tapped() && open());
    look();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      look();
      // An iPhone can tell of the tap just after it says that the app is there.
      setTimeout(look, 500);
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
