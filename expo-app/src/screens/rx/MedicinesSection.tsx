import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { form, useForm } from '../../form';
import type { PrescriptionItem } from '../../prescription';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { confirm } from '../../ui/ConfirmSheet';
import { EmptyState } from '../../ui/EmptyState';
import { Text } from '../../ui/Text';
import { radius, space, themed } from '../../ui/tokens';
import { MedicineCard, type CardFocus } from './MedicineCard';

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
  const addCustom = () => {
    setRemoved(undefined);
    setFocus({ key: form.addCustom(), on: 'generic' });
  };
  const clear = async () => {
    const yes = await confirm({
      title: 'Remove all medicines?',
      message: `This removes ${count(items.length)}. The patient and your details stay.`,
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
    />
  ));
  if (gone) {
    rows.splice(
      gone.at,
      0,
      <View key="removed" style={styles.removed}>
        <Text style={styles.removedText}>Removed {gone.name}.</Text>
        <Button ref={undoButton} title="Undo" label={`Undo removing ${gone.name}`} onPress={gone.undo} />
      </View>,
    );
  }

  return (
    <Section title="Medicines" action={items.length > 0 ? <Button title="Clear all" label="Clear all medicines" kind="danger" onPress={clear} /> : null}>
      {items.length === 0 && <EmptyState icon="logo" title="No medicines yet" text="Find a drug in Search and press Add, or add your own." />}
      {rows}
      <Button ref={addButton} title="Add custom medicine" icon="plus" onPress={addCustom} />
      <Text role="status" aria-live="polite" style={styles.said}>
        {said}
      </Text>
    </Section>
  );
}

const useStyles = themed((c) => ({
  removed: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.s,
    padding: space.s,
    paddingLeft: space.m,
    borderRadius: radius.control,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.edge,
  },
  removedText: { flexGrow: 1, flexShrink: 1 },
  /** Heard by screen readers, not seen. */
  said: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
}));
