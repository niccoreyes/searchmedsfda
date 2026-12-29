import { useState } from 'react';
import { View } from 'react-native';

import type { PageKind, Prescription } from '../../prescription';
import { contentsOf } from '../../save';
import { discardWaiting, showWaiting, waitingForms, type WaitingForm } from '../../store/keeping';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { confirm } from '../../ui/ConfirmSheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { forgetPlaces } from '../rx/place';

const tell = (error: Error) => showSnackbar({ text: error.message, tone: 'danger' });

/** Forms that were left without being saved. One line until the doctor asks for them. */
export function NotSaved({ onOpen }: { onOpen: (page: PageKind) => void }) {
  const forms = waitingForms.use((value) => value);
  const [open, setOpen] = useState(false);
  if (!forms.length) return null;
  const count = `${forms.length} ${forms.length === 1 ? 'form' : 'forms'} not saved`;
  const show = async (waiting: WaitingForm) => {
    if (!(await showWaiting(waiting))) return;
    forgetPlaces();
    onOpen(waiting.part.items.length || !waiting.part.tests.length ? 'rx' : 'labs');
  };
  const discard = async (which: WaitingForm[]) => {
    const all = which.length > 1;
    const sure = await confirm({ title: all ? `Discard ${which.length} forms?` : 'Discard this form?', message: `${all ? 'They were' : 'It was'} never saved. This cannot be undone.`, confirm: all ? 'Discard all' : 'Discard form' });
    if (sure) await discardWaiting(which);
  };
  return (
    <Card style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
        <Text variant="small" tone="inkMuted" style={{ flexGrow: 1 }}>
          {count}
        </Text>
        <Button kind="ghost" size="small" title={open ? 'Hide' : 'Show'} label={`${open ? 'Hide' : 'Show'} forms not saved`} expanded={open} onPress={() => setOpen(!open)} />
        {open && forms.length > 1 && <Button kind="danger" size="small" title="Discard all" label="Discard all forms not saved" onPress={() => void discard(forms).catch(tell)} />}
      </View>
      {open &&
        [...forms].reverse().map((waiting) => {
          const { patientName, day } = waiting.part;
          const name = patientName.trim() || 'No name';
          return (
            <View key={String(waiting.keys[0])} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 180 }}>
                <Text variant="small">{name}</Text>
                <Text variant="small" tone="inkMuted">
                  {[day, contentsOf(waiting.part as Prescription)].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Button kind="ghost" size="small" title="Open" label={`Open the form for ${name}, ${day}`} onPress={() => void show(waiting).catch(tell)} />
              <Button kind="danger" size="small" title="Discard" label={`Discard the form for ${name}, ${day}`} onPress={() => void discard([waiting]).catch(tell)} />
            </View>
          );
        })}
    </Card>
  );
}
