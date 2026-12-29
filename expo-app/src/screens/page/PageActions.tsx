import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { form, refreshDate, useForm } from '../../form';
import { gapsOf, type Gap } from '../../gaps';
import type { PageKind, Sheet } from '../../prescription';
import { canSend, prepareSend, printPrescription, savePictures, sendPage } from '../../rx-page/output';
import { SignatureSheet } from '../../signature/SignatureSheet';
import { ActionBar } from '../../ui/ActionBar';
import { Button } from '../../ui/Button';
import { showSnackbar } from '../../ui/Snackbar';
import { finished } from '../../support/support';
import { leadTo } from '../rx/lead';
import { GapsSheet } from './GapsSheet';

interface Way {
  title: string;
  before: string;
  work: (rx: Sheet) => Promise<string | void>;
}
const PICTURE: Way = { title: 'Save picture', before: 'Before you save', work: savePictures };
const SEND: Way = { title: 'Send', before: 'Before you send', work: sendPage };
const PRINT: Way = { title: 'Print', before: 'Before you print', work: printPrescription };

/** The ways a page leaves the app. */
export function PageActions({ kind, onForm, locked }: { kind: PageKind; onForm: () => void; locked: boolean }) {
  const [busy, setBusy] = useState(false);
  /** Waiting for what is missing. */
  const [asked, setAsked] = useState<{ way: Way; gaps: Gap[] }>();
  const [signing, setSigning] = useState<Way>();
  const { width, fontScale } = useWindowDimensions();
  const roomy = width >= 360 * fontScale;

  const current = useForm((rx) => rx);
  const sheet = useMemo(() => ({ ...current, kind }), [current, kind]);
  useEffect(() => {
    if (!canSend || locked) return;
    let drop = () => {};
    // After the page itself is drawn.
    const timer = setTimeout(() => (drop = prepareSend(sheet)), 300);
    return () => {
      clearTimeout(timer);
      drop();
    };
  }, [sheet, locked]);

  // A question left open belongs to the form it was asked about, and must not come back after unlocking.
  useEffect(() => {
    setAsked(undefined);
    setSigning(undefined);
  }, [current.id, locked]);

  const run = async ({ work }: Way) => {
    setBusy(true);
    try {
      refreshDate();
      const now = form.get();
      // The same object while nothing changed, so that a picture made ahead still counts.
      const text = await work(now === current ? sheet : { ...now, kind });
      if (text) showSnackbar({ text, tone: 'success' });
      // Android tells that its print window opened, not whether anything was printed.
      if (work !== PRINT.work || Platform.OS !== 'android') {
        form.finish(now, { pages: [kind] });
        finished(now);
      }
    } catch (error) {
      showSnackbar({ text: error instanceof Error ? error.message : 'That did not work.', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };
  const start = (way: Way) => {
    if (locked) return;
    const gaps = gapsOf(form.get(), kind);
    if (gaps.length) setAsked({ way, gaps });
    else void run(way);
  };
  // The button in the message that follows signing must print the signed page.
  const latest = useRef(start);
  latest.current = start;
  const fill = (gap: Gap) => {
    setAsked(undefined);
    if (gap.field === 'signature') return setSigning(asked!.way);
    leadTo(gap.field);
    onForm();
  };

  const button = (way: Way, props: Partial<Parameters<typeof Button>[0]>) => (
    <Button title={way.title} size="large" disabled={busy || locked} onPress={() => start(way)} style={GROW} {...props} />
  );
  return (
    <ActionBar>
      {button(PICTURE, { title: 'Picture', label: 'Save picture', ...(roomy && { icon: 'picture' }) })}
      {canSend && button(SEND, roomy ? { icon: 'share' } : {})}
      {button(PRINT, { kind: 'primary', ...(roomy && { icon: 'print' }) })}
      {asked && (
        <GapsSheet
          title={asked.way.before}
          anyway={`${asked.way.title} anyway`}
          gaps={asked.gaps}
          onClose={() => setAsked(undefined)}
          onFill={fill}
          onContinue={() => {
            setAsked(undefined);
            void run(asked.way);
          }}
        />
      )}
      <SignatureSheet
        visible={signing !== undefined}
        onClose={() => setSigning(undefined)}
        {...(signing && { next: { title: signing.title, onPress: () => latest.current(signing) } })}
      />
    </ActionBar>
  );
}

const GROW = { flexGrow: 1, maxWidth: 320 };
