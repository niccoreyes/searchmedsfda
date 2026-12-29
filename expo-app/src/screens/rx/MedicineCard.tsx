import { memo, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { form } from '../../form';
import { kindOf, kindTitle } from '../../kinds';
import type { PrescriptionItem } from '../../prescription';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { FieldGroup, fieldRow, GroupLine } from '../../ui/FieldShell';
import { Text } from '../../ui/Text';
import { REAL_KEYBOARD, TextField, type TextFieldRef } from '../../ui/TextField';
import { radius, space, themed } from '../../ui/tokens';
import { showItem } from '../details/details';
import { line } from './layout';
import { target, useNeeded } from './lead';
import { bringUp, bringUpIfCovered } from './place';
import { useSigSuggestions } from './sigSuggestions';

export type CardFocus = 'card' | 'up' | 'down' | 'generic' | 'quantity';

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
  /** Another medicine still needs its quantity, and Next on Sig goes there. */
  goesOn: boolean;
  onNext: (key: string) => void;
}

type FieldName = Exclude<keyof PrescriptionItem, 'key' | 'reg' | 'kind'>;

export const MedicineCard = memo(function MedicineCard({ item, index, count, focusOn, onMove, onDuplicate, onRemove, onFocused, goesOn, onNext }: MedicineCardProps) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const number = index + 1;
  const kind = kindOf(item);
  // Open for a medicine typed by hand; after that only the doctor opens and closes it.
  const [editing, setEditing] = useState(() => !item.generic && !item.brand);
  const wanted = target.use((field) => field === `generic-${item.key}`);
  useLayoutEffect(() => {
    if (wanted) setEditing(true);
  }, [wanted]);
  const needed = useNeeded(`generic-${item.key}`, (item.generic || item.brand).trim() !== '');
  const card = useRef<ComponentRef<typeof View>>(null);
  const written = useRef<ComponentRef<typeof View>>(null);
  const up = useRef<ComponentRef<typeof View>>(null);
  const down = useRef<ComponentRef<typeof View>>(null);
  const fields = useRef<Partial<Record<FieldName, TextFieldRef | null>>>({});

  const suggestions = useSigSuggestions({
    number,
    sig: item.sig,
    generic: item.generic,
    brand: item.brand,
    form: item.form,
    quantity: { value: item.quantity, strength: item.strength, onChange: (quantity) => form.updateItem(item.key, { quantity }) },
    meant: item.meant,
    onMeant: kindOf(item) === 'device' ? undefined : (meant) => form.setMeant(item.key, meant),
    onChange: (sig) => form.updateItem(item.key, { sig }),
  });

  useLayoutEffect(() => {
    if (!focusOn) return;
    const target = { card: card.current, up: up.current, down: down.current, generic: fields.current.generic, quantity: fields.current.quantity }[focusOn];
    target?.focus();
    if (focusOn === 'quantity' && !REAL_KEYBOARD) bringUp(card.current);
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
    // "od" and "bid" are not misspelt, and neither is the name of a drug.
    autoCorrect: false,
    spellCheck: false,
    enterKeyHint: next ? ('next' as const) : ('done' as const),
    submitBehavior: next ? ('submit' as const) : ('blurAndSubmit' as const),
    onSubmitEditing: () => next && fields.current[next]?.focus(),
  });

  // The suggestions are below these two. An open name and strength would leave no room for them.
  const seeSuggestions = { onFocus: () => bringUpIfCovered(() => (editing ? written.current : card.current)) };

  const wording = (name: FieldName, label: string, next: FieldName) => (
    <TextField
      label={`${label} ${number}`}
      shortLabel={label}
      box={{ flexGrow: 1, flexShrink: 1, flexBasis: (name === 'generic' || name === 'brand' ? 220 : 120) * fontScale }}
      autoCapitalize={name === 'strength' ? 'none' : 'sentences'}
      {...field(name, next)}
      {...(needed && name === 'generic' && { error: needed })}
    />
  );

  return (
    <View ref={card} tabIndex={-1} role="group" aria-label={`${kindTitle(kind)} ${number}`} style={styles.card}>
      <FieldGroup>
        <GroupLine style={styles.head}>
          <View style={styles.number}>
            <Text variant="caption" tone="onPrimary" maxFontSizeMultiplier={1.3} style={{ fontWeight: '600' }}>
              {number}
            </Text>
          </View>
          <View style={styles.name}>
            {kind !== 'medicine' && <Badge text={kindTitle(kind)} tone="info" />}
            <Text variant="strong" tone={item.generic || item.brand ? 'ink' : 'inkFaint'} selectable>
              {item.generic || item.brand || 'New medicine'}
            </Text>
            {item.generic && item.brand ? (
              <Text variant="label" tone="accent" selectable>
                {item.brand}
              </Text>
            ) : null}
            {item.strength || item.form ? (
              <Text variant="small" tone="inkMuted" selectable>
                <Text variant="button">{item.strength}</Text>
                {item.strength && item.form ? '  ' : ''}
                {item.form}
              </Text>
            ) : null}
            {form.wasReworded(item.key) && !item.reg && (
              <Text variant="meta" tone="inkMuted" role="status">
                Wording changed, so the registration number and drug code were removed.
              </Text>
            )}
          </View>
        </GroupLine>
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
        <View ref={written} style={[fieldRow, line]}>
          <TextField label={`Quantity ${number}`} shortLabel="Quantity" box={{ flexGrow: 1, flexBasis: 88 * fontScale }} {...field('quantity', 'sig')} {...seeSuggestions} />
          <TextField
            label={`Sig ${number}`}
            shortLabel="Sig"
            box={{ flexGrow: 4, flexShrink: 1, flexBasis: 170 * fontScale }}
            placeholder="1 tablet twice a day"
            grow
            {...field('sig')}
            {...seeSuggestions}
            {...(goesOn && { enterKeyHint: 'next', submitBehavior: 'submit', onSubmitEditing: () => onNext(item.key) })}
            {...suggestions.fieldProps}
          />
        </View>
        {suggestions.line}
        <GroupLine style={styles.actions}>
          <IconButton plain size="small" ref={up} icon="arrow-up" label={`Move medicine ${number} up`} disabled={index === 0} onPress={() => onMove(item.key, -1)} />
          <IconButton plain size="small" ref={down} icon="arrow-down" label={`Move medicine ${number} down`} disabled={index === count - 1} onPress={() => onMove(item.key, 1)} />
          <IconButton plain size="small" icon="copy" label={`Duplicate medicine ${number}`} onPress={() => onDuplicate(item.key)} />
          {(item.generic || item.brand) !== '' && <IconButton plain size="small" icon="info" label={`Details and prices of medicine ${number}`} onPress={() => void showItem(item)} />}
          <View style={{ flexGrow: 1 }} />
          <Button title={editing ? 'Close' : 'Edit'} label={`${editing ? 'Close' : 'Edit'} name and strength of medicine ${number}`} kind="ghost" size="small" expanded={editing} onPress={() => setEditing(!editing)} />
          <Button title="Remove" label={`Remove medicine ${number}`} kind="danger" size="small" onPress={() => onRemove(item.key)} />
        </GroupLine>
      </FieldGroup>
    </View>
  );
});

const useStyles = themed((c) => ({
  card: { borderRadius: radius.card },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  number: { minWidth: 22, height: 22, marginTop: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: c.primary },
  name: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s, paddingLeft: space.xs },
}));
