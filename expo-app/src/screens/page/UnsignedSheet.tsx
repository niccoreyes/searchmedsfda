import { View } from 'react-native';

import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

interface UnsignedSheetProps {
  visible: boolean;
  onClose: () => void;
  onSign: () => void;
  onContinue: () => void;
}

/** Asked before anything leaves the app without a signature. */
export const UnsignedSheet = ({ visible, onClose, onSign, onContinue }: UnsignedSheetProps) => (
  <Sheet visible={visible} title="No signature" icon="pen" onClose={onClose}>
    <Text tone="inkMuted">This prescription has no signature. It will be exported unsigned unless you add one first.</Text>
    <View style={{ gap: space.s }}>
      <Button title="Add signature" icon="pen" kind="primary" onPress={onSign} />
      <Button title="Export unsigned" onPress={onContinue} />
    </View>
  </Sheet>
);
