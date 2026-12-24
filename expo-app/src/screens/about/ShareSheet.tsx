import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';

const ADDRESS = 'https://rxbuilder.vercel.app/';

export const ShareSheet = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => (
  <Sheet visible={visible} title="Share Rx Builder" onClose={onClose}>
    <Text tone="inkMuted">Send this address to a colleague:</Text>
    <Text variant="strong" selectable>
      {ADDRESS}
    </Text>
  </Sheet>
);
