import { useState } from 'react';
import { View } from 'react-native';

import { flushDraft, form } from '../form';
import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';
import { showSnackbar, type SnackbarMessage } from '../ui/Snackbar';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';
import { fitSketch, isTooSmall, type Drawing, type Sketch } from './ink';
import { SignaturePad } from './SignaturePad';

/** Keeps a new signature at once, so that closing the app cannot lose it. */
export function keepSignature(signature: Parameters<typeof form.update>[0]['signature'] & {}, text: string, action?: SnackbarMessage['action']) {
  form.update({ signature });
  flushDraft();
  showSnackbar({ text, tone: 'success', ...(action && { action }) });
}

/** The only place where a signature can be drawn. Nothing changes until Use signature is pressed. */
export const SignatureSheet = ({ visible, ...props }: SigningProps & { visible: boolean }) => (visible ? <Signing {...props} /> : null);

interface SigningProps {
  onClose: () => void;
  /** What the signature was asked for. Offered as the next step once signed. */
  next?: SnackbarMessage['action'];
}

function Signing({ onClose, next }: SigningProps) {
  const [drawing, setDrawing] = useState<Sketch>();
  const [tooSmall, setTooSmall] = useState(false);
  const strokes = drawing?.strokes ?? [];
  const change = (edit: (strokes: Drawing['strokes']) => Drawing['strokes']) => {
    setTooSmall(false);
    setDrawing((now) => now && { ...now, strokes: edit(now.strokes) });
  };
  const use = () => {
    if (!drawing || isTooSmall(strokes)) return setTooSmall(true);
    const { width, height } = drawing;
    keepSignature({ kind: 'strokes', width, height, strokes }, next ? 'Signed.' : 'Signature saved.', next);
    onClose();
  };
  return (
    <Sheet full visible title="Sign" onClose={onClose} done={{ title: 'Use signature', onPress: use, disabled: !strokes.length }}>
      <SignaturePad
        strokes={strokes}
        onStart={() => setTooSmall(false)}
        onStroke={(stroke) => change((all) => [...all, stroke])}
        onSize={(size) => setDrawing((now) => (now ? fitSketch(now, size) : { ...size, strokes: [], shrunk: 1 }))}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
        <Text variant="small" role="status" tone={tooSmall ? 'danger' : 'inkMuted'} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140 }}>
          {tooSmall ? 'That is too small to be a signature. Please sign again.' : 'Use your finger, a stylus or a mouse.'}
        </Text>
        <Button title="Undo" label="Undo last stroke" disabled={!strokes.length} onPress={() => change((all) => all.slice(0, -1))} />
        <Button title="Clear" disabled={!strokes.length} onPress={() => change(() => [])} />
      </View>
    </Sheet>
  );
}
