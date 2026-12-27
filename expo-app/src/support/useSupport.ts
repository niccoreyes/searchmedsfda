import { useEffect } from 'react';
import { AppState } from 'react-native';

import { phone } from './phone';
import { donations, lookForGoal } from './support';

/** Each time the app comes to the front: whether there is a goal, and whether a tap on the reminder opened it. That leads to the card in About. */
export function useSupport(open: () => void) {
  useEffect(() => {
    if (!donations) {
      // A version without this part shows no reminder of the version before it.
      phone.cancelReminder();
      return;
    }
    const look = () => void (phone.tapped() && open());
    look();
    void lookForGoal();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void lookForGoal();
      look();
      // An iPhone can tell of the tap just after it says that the app is there.
      setTimeout(look, 500);
    });
    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
