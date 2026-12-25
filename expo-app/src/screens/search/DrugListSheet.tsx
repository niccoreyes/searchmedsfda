import { useState } from 'react';
import { Platform } from 'react-native';

import type { DrugListInfo } from '../../drugs/client.types';
import { checkForNewerList, useDrugList, restoreShippedList } from '../../drugs/list';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { loadCsv } from './loadCsv';
import { pickCsv } from './pickCsv';

const SOURCE: Record<DrugListInfo['source'], string> = {
  shipped: 'The list that came with the app',
  server: 'Downloaded from the terminology server',
  file: 'Your own file',
};

type Note = { tone: 'info' | 'success' | 'danger'; text: string };

/** Where the drug list came from, and the ways to change it. */
export function DrugListSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { info } = useDrugList();
  const [note, setNote] = useState<Note>();
  const [busy, setBusy] = useState(false);
  if (!info) return null;

  const work = async (task: () => Promise<Note | undefined>) => {
    setBusy(true);
    try {
      setNote(await task());
    } catch {
      setNote({ tone: 'danger', text: 'That did not work. The drug list was not changed.' });
    } finally {
      setBusy(false);
    }
  };

  const reload = () =>
    work(async () => {
      setNote({ tone: 'info', text: 'Downloading the list from the server. This can take a few minutes; you can keep searching.' });
      const state = await checkForNewerList(true);
      if (state === 'updated') return { tone: 'success', text: 'The list from the server is now in use.' };
      if (state === 'failed') return { tone: 'danger', text: 'The server could not be reached. The drug list was not changed.' };
      return undefined;
    });

  const choose = () =>
    work(async () => {
      const file = await pickCsv();
      if (!file) return undefined;
      setNote({ tone: 'info', text: `Reading ${file.name}…` });
      const { ok, message } = await loadCsv(file.name, file.read);
      return { tone: ok ? 'success' : 'danger', text: message };
    });

  const restore = () =>
    work(async () => {
      await restoreShippedList();
      return { tone: 'success', text: "Back to the app's drug list." };
    });

  return (
    <Sheet visible={visible} title="Drug list" icon="page" onClose={onClose}>
      <Text variant="strong">{`${info.count.toLocaleString()} ${info.count === 1 ? 'drug' : 'drugs'}`}</Text>
      <Text selectable>{`Source: ${SOURCE[info.source]}${info.name ? `, ${info.name}` : ''}`}</Text>
      <Text selectable>{info.version ? `Version or date: ${info.version}` : 'The file gives no date.'}</Text>
      <Text>Expired registrations are not listed.</Text>
      {note && <Banner tone={note.tone} text={note.text} />}
      <Button title="Reload from the server" icon="load" disabled={busy} onPress={reload} />
      <Button title="Load your own CSV" icon="upload" disabled={busy} onPress={choose} />
      {info.source !== 'shipped' && <Button title="Use the app's list" disabled={busy} onPress={restore} />}
      <Text variant="small" tone="inkMuted">
        {`A file you load stays on this device until you reload from the server or go back to the app's list.${Platform.OS === 'web' ? ' You can also drop a CSV file on the page.' : ''}`}
      </Text>
    </Sheet>
  );
}
