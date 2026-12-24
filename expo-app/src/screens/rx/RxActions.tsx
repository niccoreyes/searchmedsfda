import { useState } from 'react';

import { draftTrouble, form } from '../../form';
import { missingForSave, savePrescription } from '../../save';
import { ActionBar } from '../../ui/ActionBar';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { askToUnlock } from '../unlock/unlock';

export function RxActions({ onPreview }: { onPreview: () => void }) {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (draftTrouble.get() === 'other tab') {
      return showSnackbar({ text: 'Not saved. First choose which version to keep, at the top.', tone: 'danger' });
    }
    const missing = missingForSave(form.get());
    if (missing) return showSnackbar({ text: missing, tone: 'danger' });
    setSaving(true);
    try {
      if (!(await askToUnlock('save'))) return showSnackbar({ text: 'Not saved. The form is still here.' });
      const rx = form.get();
      await savePrescription(rx);
      const medicines = `${rx.items.length} ${rx.items.length === 1 ? 'medicine' : 'medicines'}`;
      showSnackbar({ text: `Saved on this device. ${rx.patientName.trim()}, ${medicines}.`, tone: 'success' });
    } catch (error) {
      showSnackbar({ text: `Not saved. ${error instanceof Error ? error.message : ''}`, tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };
  return (
    <ActionBar>
      <Button title="Save" size="large" icon="save" disabled={saving} onPress={save} style={GROW} />
      <Button title="View page" size="large" icon="page" kind="primary" onPress={onPreview} style={MAIN} />
    </ActionBar>
  );
}

const GROW = { flexGrow: 1, flexBasis: 100, maxWidth: 240 };
const MAIN = { flexGrow: 2, flexBasis: 160, maxWidth: 360 };
