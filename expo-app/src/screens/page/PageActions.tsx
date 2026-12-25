import { useState } from 'react';

import { form } from '../../form';
import type { PageKind, Sheet } from '../../prescription';
import { canSharePdf, printPrescription, savePictures, sharePdf } from '../../rx-page/output';
import { SignatureSheet } from '../../signature/SignatureSheet';
import { ActionBar } from '../../ui/ActionBar';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { UnsignedSheet } from './UnsignedSheet';

type Export = (rx: Sheet) => Promise<string | void>;

export function PageActions({ kind }: { kind: PageKind }) {
  const [busy, setBusy] = useState(false);
  const [unsigned, setUnsigned] = useState<Export>();
  const [signing, setSigning] = useState(false);

  const run = async (work: Export) => {
    setBusy(true);
    try {
      const text = await work({ ...form.get(), kind });
      if (text) showSnackbar({ text, tone: 'success' });
    } catch (error) {
      showSnackbar({ text: error instanceof Error ? error.message : 'That did not work.', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const start = (work: Export) => (form.get().signature ? void run(work) : setUnsigned(() => work));

  return (
    <ActionBar>
      <Button title="Picture" label="Save picture" icon="picture" disabled={busy} onPress={() => start(savePictures)} style={GROW} />
      {canSharePdf && <Button title="PDF" label="Share PDF" icon="share" disabled={busy} onPress={() => start(sharePdf)} style={GROW} />}
      <Button title="Print" icon="print" kind="primary" disabled={busy} onPress={() => start(printPrescription)} style={GROW} />
      <UnsignedSheet
        visible={unsigned !== undefined}
        onClose={() => setUnsigned(undefined)}
        onSign={() => {
          setUnsigned(undefined);
          setSigning(true);
        }}
        onContinue={() => {
          setUnsigned(undefined);
          void run(unsigned!);
        }}
      />
      <SignatureSheet visible={signing} onClose={() => setSigning(false)} />
    </ActionBar>
  );
}

const GROW = { flexGrow: 1, maxWidth: 320 };
