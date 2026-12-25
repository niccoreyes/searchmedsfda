import { useState } from 'react';

import { draftTrouble, form } from '../../form';
import { missingForSave } from '../../gaps';
import type { PageKind } from '../../prescription';
import { contentsOf, saveForm } from '../../save';
import { ActionBar } from '../../ui/ActionBar';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { SendButton } from '../record/record';
import { askToUnlock } from '../unlock/unlock';
import { leadTo } from './lead';

export function RxActions({ kind, onPreview }: { kind: PageKind; onPreview: () => void }) {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (draftTrouble.get() === 'other tab') {
      return showSnackbar({ text: 'Not saved. First choose which version to keep, at the top.', tone: 'danger' });
    }
    const missing = missingForSave(form.get(), kind);
    if (missing?.on === kind) return leadTo(missing.field, missing.save);
    if (missing) return showSnackbar({ text: `Not saved. A ${missing.on === 'rx' ? 'medicine' : 'lab test'} has no name yet.`, tone: 'danger' });
    setSaving(true);
    try {
      if (!(await askToUnlock('save'))) return showSnackbar({ text: 'Not saved. The form is still here.' });
      const rx = await saveForm();
      showSnackbar({ text: `Saved on this device. ${rx.patientName.trim()}, ${contentsOf(rx)}.`, tone: 'success' });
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
      <SendButton kind={kind} />
    </ActionBar>
  );
}

const GROW = { flexGrow: 1, flexBasis: 100, maxWidth: 240 };
const MAIN = { flexGrow: 2, flexBasis: 160, maxWidth: 360 };
