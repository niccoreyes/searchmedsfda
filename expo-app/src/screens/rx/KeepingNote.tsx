import { useKeepingNote } from '../../store/keeping';
import { Text } from '../../ui/Text';

/** At the end of the form: how long it is kept. */
export const KeepingNote = () => (
  <Text variant="meta" tone="inkFaint" style={{ textAlign: 'center' }}>
    {useKeepingNote()}
  </Text>
);
