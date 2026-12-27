import { useState } from 'react';
import { ScrollView, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '../ui/Button';
import { Heading, Text } from '../ui/Text';
import { space, useColors } from '../ui/tokens';
import { askAge } from './age';

/** In place of the app for someone under 18. Nothing is deleted. */
export function AgeStop() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [asking, setAsking] = useState(false);
  const middle = { textAlign: 'center', maxWidth: 420 } as const;
  return (
    <>
      <StatusBar barStyle="default" />
      <ScrollView
        style={{ flex: 1, backgroundColor: c.page }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', gap: space.l, padding: space.xl, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }}
      >
        <Heading level={1} style={middle}>
          For licensed prescribers
        </Heading>
        <Text style={middle}>Rx Builder is for health professionals who are 18 or older. The store says that the person using this phone is younger.</Text>
        <Text tone="inkMuted" style={middle}>
          If that is not right, correct the age in the settings of the phone or the store account, and check again. Nothing saved in the app was deleted.
        </Text>
        <Button
          kind="primary"
          title="Check again"
          disabled={asking}
          onPress={() => {
            setAsking(true);
            void askAge(true).finally(() => setAsking(false));
          }}
        />
      </ScrollView>
    </>
  );
}
