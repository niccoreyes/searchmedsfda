import { useState } from 'react';

import { form } from '../../form';
import { canSharePdf, printPrescription, savePng, sharePdf } from '../../rx-page/output';
import { ActionBar } from '../../ui/ActionBar';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';

export function PageActions() {
  const [busy, setBusy] = useState(false);
  const run = async (work: Promise<string | void>) => {
    setBusy(true);
    try {
      const text = await work;
      if (text) showSnackbar({ text, tone: 'success' });
    } catch (error) {
      showSnackbar({ text: error instanceof Error ? error.message : 'That did not work.', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <ActionBar>
      <Button title="Picture" label="Save picture" icon="picture" disabled={busy} onPress={() => run(savePng(form.get()))} style={GROW} />
      {canSharePdf && <Button title="PDF" label="Share PDF" icon="share" disabled={busy} onPress={() => run(sharePdf(form.get()))} style={GROW} />}
      <Button title="Print" icon="print" kind="primary" disabled={busy} onPress={() => run(printPrescription(form.get()))} style={GROW} />
    </ActionBar>
  );
}

const GROW = { flexGrow: 1, maxWidth: 320 };
