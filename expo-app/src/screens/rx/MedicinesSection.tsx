import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { form, useForm } from '../../form';
import { countKinds } from '../../kinds';
import type { PrescriptionItem } from '../../prescription';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { confirm } from '../../ui/ConfirmSheet';
import { announce, hideSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { radius, space, themed } from '../../ui/tokens';
import { QuickAdd } from './QuickAdd';
import { focusField } from '../../ui/fields';
import { MedicineCard, type CardFocus } from './MedicineCard';
import { bringUp, toWrite } from './place';

const nameOf = (item: PrescriptionItem) => item.generic || item.brand || 'the new medicine';
const count = (n: number) => `${n} ${n === 1 ? 'medicine' : 'medicines'}`;

interface Removed {
  prescription: string;
  at: number;
  name: string;
  undo: () => void;
}

export function MedicinesSection() {
  const styles = useStyles();
  const items = useForm((rx) => rx.items);
  const prescription = useForm((rx) => rx.id);
  const [focus, setFocus] = useState<{ key: string; on: CardFocus }>();
  const [removed, setRemoved] = useState<Removed>();
  const [said, setSaid] = useState('');
  const [text, setText] = useState('');
  const quickAdd = useRef<ComponentRef<typeof View>>(null);
  const undoButton = useRef<ComponentRef<typeof View>>(null);
  const addButton = useRef<ComponentRef<typeof View>>(null);
  const toAdd = useRef(false);
  const focused = useCallback(() => setFocus(undefined), []);
  const gone = removed?.prescription === prescription ? removed : undefined;

  const say = useCallback((text: string) => {
    setSaid(text);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, []);

  useEffect(() => undoButton.current?.focus(), [removed]);
  useLayoutEffect(() => {
    if (!toAdd.current || items.length) return;
    toAdd.current = false;
    addButton.current?.focus();
  }, [items]);

  const move = useCallback(
    (key: string, by: -1 | 1) => {
      setRemoved(undefined);
      form.moveItem(key, by);
      const moved = form.get().items;
      const at = moved.findIndex((item) => item.key === key);
      // At either end the button just used is off, so the focus goes to the other one.
      const end = by < 0 ? at === 0 : at === moved.length - 1;
      setFocus({ key, on: (by < 0) !== end ? 'up' : 'down' });
      say(`Moved ${nameOf(moved[at]!)} to position ${at + 1} of ${moved.length}.`);
    },
    [say],
  );
  const duplicate = useCallback(
    (key: string) => {
      setRemoved(undefined);
      const copy = form.duplicateItem(key);
      const at = form.get().items.findIndex((item) => item.key === copy);
      setFocus({ key: copy, on: 'card' });
      say(`Duplicated ${nameOf(form.get().items[at]!)} as medicine ${at + 1}.`);
    },
    [say],
  );
  const remove = useCallback(
    (key: string) => {
      const { id, items: before } = form.get();
      const at = before.findIndex((item) => item.key === key);
      const name = nameOf(before[at]!);
      // Its Undo would stand beside the one shown here.
      hideSnackbar();
      const undo = form.removeItem(key);
      setRemoved({
        prescription: id,
        at,
        name,
        undo: () => {
          undo();
          setRemoved(undefined);
          setFocus({ key, on: 'card' });
          say(`Put back ${name}.`);
        },
      });
      say(`Removed ${name}. ${count(before.length - 1)} left.`);
    },
    [say],
  );
  const write = useCallback((key: string) => setFocus({ key, on: 'quantity' }), []);
  const waiting = toWrite.use((key) => key);
  useEffect(() => {
    if (!waiting) return;
    toWrite.set(undefined);
    write(waiting);
  }, [waiting, write]);
  const addTyped = (name: string) => {
    setRemoved(undefined);
    announce(`Added ${name} as typed.`);
    return form.addCustom(name);
  };
  const addUnlisted = () => {
    const name = text.trim();
    setText('');
    if (name) return write(addTyped(name));
    setRemoved(undefined);
    // Without a name that is what to type next.
    setFocus({ key: form.addCustom(), on: 'generic' });
  };
  /** The next medicine without a quantity, from this one on and round to the first. */
  const goOn = useCallback(
    (key: string) => {
      const all = form.get().items;
      const at = all.findIndex((item) => item.key === key);
      const open = [...all.slice(at + 1), ...all.slice(0, at)].find((item) => !item.quantity.trim());
      if (open) write(open.key);
    },
    [write],
  );
  const addAnother = () => {
    focusField('items');
    bringUp(quickAdd.current);
  };
  const clear = async () => {
    const yes = await confirm({
      title: 'Remove all medicines?',
      message: `This removes ${countKinds(items).join(', ')}. The patient and your details stay.`,
      confirm: 'Remove all',
    });
    if (!yes) return;
    setRemoved(undefined);
    toAdd.current = true;
    form.clearItems();
    say('All medicines removed.');
  };

  const rows = items.map((item, index) => (
    <MedicineCard
      key={item.key}
      item={item}
      index={index}
      count={items.length}
      focusOn={focus?.key === item.key ? focus.on : undefined}
      onMove={move}
      onDuplicate={duplicate}
      onRemove={remove}
      onFocused={focused}
      goesOn={items.some((other) => other !== item && !other.quantity.trim())}
      onNext={goOn}
    />
  ));
  if (gone) {
    rows.splice(
      gone.at,
      0,
      <View key="removed" style={styles.removed}>
        <Text variant="small" tone="inkMuted" style={styles.removedText}>Removed {gone.name}.</Text>
        <Button ref={undoButton} title="Undo" kind="quiet" size="small" label={`Undo removing ${gone.name}`} onPress={gone.undo} />
      </View>,
    );
  }

  return (
    <Section bare title="Medicines" action={
        <View style={styles.actions}>
          <Button ref={addButton} title="Not in the list" label="Custom medicine, not in the list" kind="quiet" size="small" onPress={addUnlisted} />
          {items.length > 0 && <Button title="Clear all" label="Clear all medicines" kind="danger" size="small" onPress={clear} />}
        </View>
      }
    >
      <View ref={quickAdd}>
        <QuickAdd text={text} onText={setText} addTyped={addTyped} onAdded={write} />
      </View>
      {items.length === 0 && (
        <Text variant="small" tone="inkFaint" style={styles.none}>
          No medicines yet. Add one here, or choose from the list of medicines.
        </Text>
      )}
      {rows}
      {items.length > 0 && <Button title="Add another medicine" kind="ghost" size="large" icon="plus" onPress={addAnother} />}
      <Text role="status" aria-live="polite" style={styles.said}>
        {said}
      </Text>
    </Section>
  );
}

const useStyles = themed((c) => ({
  actions: { flexDirection: 'row', gap: space.s },
  removed: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.s,
    padding: space.s,
    paddingLeft: space.m,
    borderRadius: radius.card,
    backgroundColor: c.sunken,
  },
  none: { textAlign: 'center', paddingVertical: space.m },
  removedText: { flexGrow: 1, flexShrink: 1 },
  /** Heard by screen readers, not seen. */
  said: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
}));
