import { View } from 'react-native';

import { inWords } from '../../dates';
import { form, useForm } from '../../form';
import type { NotesName } from '../../prescription';
import { Button, IconButton } from '../../ui/Button';
import { focusField } from '../../ui/fields';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

/** After repeating a prescription: its notes came along, and stand far down the form. */
export function CopiedNotes({ name }: { name: NotesName }) {
  const from = useForm((rx) => rx.notesFrom?.[name]);
  if (!from) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
      <Text variant="small" tone="inkMuted" style={{ flexGrow: 1 }}>
        {`Notes copied from ${inWords(from)}`}
      </Text>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Button title="Show" label="Show the copied notes" kind="ghost" size="small" onPress={() => focusField(name)} />
        <Button title="Clear notes" kind="ghost" size="small" onPress={() => form.update({ [name]: '' })} />
        <IconButton icon="close" label="Keep the copied notes" kind="ghost" size="small" plain onPress={() => form.keepNotes(name)} />
      </View>
    </View>
  );
}
