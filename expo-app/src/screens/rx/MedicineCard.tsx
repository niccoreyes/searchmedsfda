import { memo, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { form } from '../../form';
import type { PrescriptionItem } from '../../prescription';
import { Button, IconButton } from '../../ui/Button';
import { FieldGroup, fieldRow } from '../../ui/FieldShell';
import { Text } from '../../ui/Text';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed } from '../../ui/tokens';
import { line } from './layout';

export type CardFocus = 'card' | 'up' | 'down' | 'generic';

interface MedicineCardProps {
  item: PrescriptionItem;
  index: number;
  count: number;
  /** Set on the one card that should take the focus. */
  focusOn: CardFocus | undefined;
  onMove: (key: string, by: -1 | 1) => void;
  onDuplicate: (key: string) => void;
  onRemove: (key: string) => void;
  onFocused: () => void;
}

type FieldName = Exclude<keyof PrescriptionItem, 'key' | 'reg'>;

export const MedicineCard = memo(function MedicineCard({ item, index, count, focusOn, onMove, onDuplicate, onRemove, onFocused }: MedicineCardProps) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const number = index + 1;
  // Open for a medicine typed by hand; after that only the doctor opens and closes it.
  const [editing, setEditing] = useState(() => !item.generic && !item.brand);
  const card = useRef<ComponentRef<typeof View>>(null);
  const up = useRef<ComponentRef<typeof View>>(null);
  const down = useRef<ComponentRef<typeof View>>(null);
  const fields = useRef<Partial<Record<FieldName, TextFieldRef | null>>>({});

  useLayoutEffect(() => {
    if (!focusOn) return;
    const target = { card: card.current, up: up.current, down: down.current, generic: fields.current.generic }[focusOn];
    target?.focus();
    onFocused();
  }, [focusOn, index, onFocused]);

  const field = (name: FieldName, next?: FieldName) => ({
    id: `${name}-${item.key}`,
    ref: (input: TextFieldRef | null) => {
      fields.current[name] = input;
    },
    value: item[name],
    onChangeText: (text: string) => form.updateItem(item.key, { [name]: text }),
    autoComplete: 'off' as const,
    enterKeyHint: next ? ('next' as const) : ('done' as const),
    submitBehavior: next ? ('submit' as const) : ('blurAndSubmit' as const),
    onSubmitEditing: () => next && fields.current[next]?.focus(),
  });

  const wording = (name: FieldName, label: string, next: FieldName) => (
    <TextField
      label={`${label} ${number}`}
      shortLabel={label}
      box={{ flexGrow: 1, flexShrink: 1, flexBasis: (name === 'generic' || name === 'brand' ? 220 : 120) * fontScale }}
      autoCapitalize={name === 'strength' ? 'none' : 'sentences'}
      autoCorrect={false}
      {...field(name, next)}
    />
  );

  return (
    <View ref={card} tabIndex={-1} role="group" aria-label={`Medicine ${number}`} style={styles.card}>
      <View style={styles.head}>
        <View style={styles.number}>
          <Text variant="label" tone="onPrimary" maxFontSizeMultiplier={1.3}>
            {number}
          </Text>
        </View>
        <View style={styles.name}>
          <Text variant="strong" tone={item.generic || item.brand ? 'ink' : 'inkMuted'} selectable>
            {item.generic}
            {item.brand ? ` (${item.brand})` : item.generic ? '' : 'New medicine'}
          </Text>
          <Text variant="small" tone="inkMuted" selectable>
            {[item.strength, item.form].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <Button title={editing ? 'Close' : 'Edit'} label={`${editing ? 'Close' : 'Edit'} name and strength of medicine ${number}`} expanded={editing} onPress={() => setEditing(!editing)} />
      </View>
      <FieldGroup fill="surface">
        {editing && (
          <>
            {wording('generic', 'Generic name', 'brand')}
            {wording('brand', 'Brand name', 'strength')}
            <View style={[fieldRow, line]}>
              {wording('strength', 'Strength', 'form')}
              {wording('form', 'Form', 'quantity')}
            </View>
          </>
        )}
        <View style={[fieldRow, line]}>
          <TextField label={`Quantity ${number}`} shortLabel="Quantity" box={{ flexGrow: 1, flexBasis: 88 * fontScale }} {...field('quantity', 'sig')} />
          <TextField
            label={`Sig ${number}`}
            shortLabel="Sig"
            box={{ flexGrow: 4, flexShrink: 1, flexBasis: 170 * fontScale }}
            placeholder="1 tablet twice a day"
            {...field('sig')}
          />
        </View>
      </FieldGroup>
      {form.wasReworded(item.key) && !item.reg && (
        <Text variant="small" tone="inkMuted" role="status">
          Wording changed, so the registration number and drug code were removed.
        </Text>
      )}
      <View style={styles.actions}>
        <IconButton ref={up} icon="arrow-up" label={`Move medicine ${number} up`} disabled={index === 0} onPress={() => onMove(item.key, -1)} />
        <IconButton ref={down} icon="arrow-down" label={`Move medicine ${number} down`} disabled={index === count - 1} onPress={() => onMove(item.key, 1)} />
        <IconButton icon="copy" label={`Duplicate medicine ${number}`} onPress={() => onDuplicate(item.key)} />
        <Button title="Remove" label={`Remove medicine ${number}`} icon="trash" kind="danger" onPress={() => onRemove(item.key)} />
      </View>
    </View>
  );
});

const useStyles = themed((c) => ({
  card: { gap: space.m, padding: space.m, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.page },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  number: { minWidth: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: c.primary },
  name: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.s },
}));
