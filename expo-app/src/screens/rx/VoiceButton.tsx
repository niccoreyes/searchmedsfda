import { useState, type ComponentType } from 'react';

import { IconButton } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';

/** The sheet is fetched when first used, so that it does not slow the start of the app. */
export function VoiceButton() {
  const [Sheet, setSheet] = useState<ComponentType<{ onClose: () => void }>>();
  const open = () =>
    import('./VoiceSheet').then(
      ({ VoiceSheet }) => setSheet(() => VoiceSheet),
      () => showSnackbar({ text: 'Voice could not be loaded. Check the connection and try again.', tone: 'danger' }),
    );
  return (
    <>
      <IconButton size="large" icon="mic" label="Add medicines by voice" onPress={() => void open()} />
      {Sheet && <Sheet onClose={() => setSheet(undefined)} />}
    </>
  );
}
