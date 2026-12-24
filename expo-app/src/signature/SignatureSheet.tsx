import { useState } from 'react';
import { View } from 'react-native';

import { form } from '../form';
import type { InkPoint } from '../prescription';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';
import { PAD } from './ink';
import { SignaturePad } from './SignaturePad';

/** The only place where a signature can be drawn. Nothing changes until Use is pressed. */
export function SignatureSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [strokes, setStrokes] = useState<InkPoint[][]>([]);
  const close = () => {
    setStrokes([]);
    onClose();
  };
  const use = () => {
    form.update({ signature: { kind: 'strokes', ...PAD, strokes } });
    close();
  };
  return (
    <Sheet full visible={visible} title="Sign" onClose={close} done={{ title: 'Use', onPress: use, disabled: !strokes.length }}>
      <Text variant="small" tone="inkMuted">
        Draw with a finger, pen or mouse.
      </Text>
      <SignaturePad strokes={strokes} onStroke={(stroke) => setStrokes((all) => [...all, stroke])} />
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Button title="Undo" label="Undo last stroke" disabled={!strokes.length} onPress={() => setStrokes((all) => all.slice(0, -1))} />
        <Button title="Clear" disabled={!strokes.length} onPress={() => setStrokes([])} />
      </View>
    </Sheet>
  );
}
