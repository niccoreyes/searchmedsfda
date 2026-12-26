import { useForm } from '../../form';
import { useKeepingNote } from '../../store/keeping';
import { Text } from '../../ui/Text';

/** At the end of the form: how long it is kept. */
export function KeepingNote() {
  const note = useKeepingNote();
  const demo = useForm((rx) => rx.demo);
  return (
    <Text variant="meta" tone="inkFaint" style={{ textAlign: 'center' }}>
      {demo ? 'A demo form is not kept.' : note}
    </Text>
  );
}
