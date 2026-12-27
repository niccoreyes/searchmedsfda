import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { filled, progress } from '../../support/rules';
import { asked, byPhone, donations, goal, lookAtPhone, openKofi, remindByPhone, setReminders } from '../../support/support';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { Chip } from '../../ui/Chip';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';
import { listDate } from './listDate';

export const SupportSection = donations ? Support : () => null;

/** Always there on phones. The amounts are shown only when they were read since the app was opened. */
function Support() {
  const styles = useStyles();
  const now = goal.use((value) => value);
  const reminders = asked.use(({ off }) => !off);
  const phone = byPhone.use((value) => value);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    void lookAtPhone();
    // Back from the settings of the phone.
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && void lookAtPhone());
    return () => subscription.remove();
  }, []);
  const amount = now && `${progress(now)}, as of ${listDate(now.asOf.replaceAll('-', '.'))}`;
  return (
    <Section title="Help keep Rx Builder going">
      <Text>
        I have built and kept up free medical apps for years, and Rx Builder is one of them. No company pays for it.
      </Text>
      <Text>
        Staying in the app stores costs money every year, and so do the tools I build it with. Without help, I may not be able to keep it going.
        If Rx Builder saves you time, please help me keep it here.
      </Text>
      {now && (
        <View style={styles.goal}>
          <Text variant="label">{now.title}</Text>
          <View role="progressbar" aria-label={now.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={filled(now)} aria-valuetext={amount} style={styles.track}>
            <View style={[styles.done, { width: `${filled(now)}%` }]} />
          </View>
          <Text variant="small" tone="inkMuted">{amount}</Text>
        </View>
      )}
      <Button title="Support on Ko-fi" label="Support on Ko-fi, opens your browser" onPress={openKofi} />
      <Text variant="small" tone="inkMuted">Giving is optional and unlocks nothing. The app works the same either way.</Text>
      <View style={styles.row}>
        <Chip
          title="Remind me now and then"
          label="Remind me now and then that I can support Rx Builder"
          icons={['close', 'check']}
          selected={reminders}
          onChange={(on) => {
            setReminders(on);
            setBlocked(false);
            void lookAtPhone();
          }}
        />
        {reminders && phone !== 'none' && (
          <Chip
            title="Also by notification, monthly"
            label="Also remind me with a notification on this phone, about once a month"
            icons={['close', 'check']}
            selected={phone === 'yes'}
            onChange={(on) => void remindByPhone(on).then((done) => setBlocked(!done), () => {})}
          />
        )}
      </View>
      {blocked && (
        <Text role="status" aria-live="polite" variant="small" tone="inkMuted">
          Notifications for Rx Builder are off. You can allow them in the settings of your phone.
        </Text>
      )}
    </Section>
  );
}

const useStyles = themed((c) => ({
  goal: { gap: space.xs + 2 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: c.line },
  done: { height: 8, borderRadius: 4, backgroundColor: c.accent },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
}));
