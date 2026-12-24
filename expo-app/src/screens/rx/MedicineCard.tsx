import { memo } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { form } from '../../form';
import type { PrescriptionItem } from '../../prescription';
import { Button, IconButton } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { radius, space, themed } from '../../ui/tokens';

interface MedicineCardProps {
  item: PrescriptionItem;
  index: number;
  count: number;
}

export const MedicineCard = memo(function MedicineCard({ item, index, count }: MedicineCardProps) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const number = index + 1;
  const remove = () => {
    const undo = form.removeItem(item.key);
    showSnackbar({ text: `Removed ${item.generic || item.brand}.`, action: { title: 'Undo', onPress: undo } });
  };
  return (
    <View role="group" aria-label={`Medicine ${number}`} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.number}>
          <Text variant="label" tone="onPrimary" maxFontSizeMultiplier={1.3}>
            {number}
          </Text>
        </View>
        <View style={styles.name}>
          <Text variant="strong" selectable>
            {item.generic}
            {item.brand ? ` (${item.brand})` : ''}
          </Text>
          <Text variant="small" tone="inkMuted" selectable>
            {[item.strength, item.form].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      <View style={styles.fields}>
        <TextField
          id={`quantity-${item.key}`}
          label={`Quantity ${number}`}
          box={{ width: 104 * fontScale }}
          autoComplete="off"
          enterKeyHint="next"
          value={item.quantity}
          onChangeText={(quantity) => form.updateItem(item.key, { quantity })}
        />
        <TextField
          id={`sig-${item.key}`}
          label={`Sig ${number}`}
          box={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 * fontScale }}
          placeholder="1 tablet twice a day"
          autoComplete="off"
          enterKeyHint="done"
          value={item.sig}
          onChangeText={(sig) => form.updateItem(item.key, { sig })}
        />
      </View>
      <View style={styles.actions}>
        <IconButton icon="arrow-up" label={`Move medicine ${number} up`} disabled={index === 0} onPress={() => form.moveItem(item.key, -1)} />
        <IconButton icon="arrow-down" label={`Move medicine ${number} down`} disabled={index === count - 1} onPress={() => form.moveItem(item.key, 1)} />
        <IconButton icon="copy" label={`Duplicate medicine ${number}`} onPress={() => form.duplicateItem(item.key)} />
        <Button title="Remove" label={`Remove medicine ${number}`} icon="trash" kind="danger" onPress={remove} />
      </View>
    </View>
  );
});

const useStyles = themed((c) => ({
  card: { gap: space.m, padding: space.m, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.page },
  head: { flexDirection: 'row', gap: space.m },
  number: { minWidth: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: c.primary },
  name: { flex: 1, minWidth: 0 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: space.m },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.s },
}));
