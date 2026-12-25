import { useState } from 'react';
import { View } from 'react-native';

import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { copyText } from '../rx/clipboard';
import { appAddress } from './address';
import { InstallSection } from './InstallSection';
import { QrCode } from './QrCode';
import { shareAddress } from './shareAddress';

type Note = { tone: 'success' | 'danger'; text: string };

export function ShareSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [note, setNote] = useState<Note>();
  const address = appAddress();
  // Messages at the bottom of the screen would be behind the sheet, so the sheet shows its own.
  const copy = () =>
    copyText(address).then(
      () => setNote({ tone: 'success', text: 'Link copied.' }),
      () => setNote({ tone: 'danger', text: 'The link could not be copied. Select it and copy it.' }),
    );
  return (
    <Sheet
      visible={visible}
      title="Share Rx Builder"
      icon="share"
      onClose={() => {
        setNote(undefined);
        onClose();
      }}
    >
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <QrCode text={address} label={`QR code for ${address}`} />
        <Text variant="strong" selectable style={{ textAlign: 'center' }}>
          {address}
        </Text>
        <Text variant="small" tone="inkMuted" style={{ textAlign: 'center' }}>
          Shares this address only.
        </Text>
      </View>
      {shareAddress && (
        <Button kind="primary" title="Share link" icon="share" onPress={() => shareAddress!(address).catch(copy)} />
      )}
      <Button kind={shareAddress ? 'secondary' : 'primary'} title="Copy link" icon="copy" onPress={copy} />
      {note && <Banner tone={note.tone} text={note.text} />}
      <InstallSection bare />
    </Sheet>
  );
}
