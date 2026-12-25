import { lazy, Suspense, useState } from 'react';
import { View } from 'react-native';

import type { RefreshState } from '../../drugs/client.types';
import { loadDrugList, useDrugList } from '../../drugs/list';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import type { Found } from './useDrugSearch';

const DrugListSheet = lazy(() => import('./DrugListSheet').then((m) => ({ default: m.DrugListSheet })));

const REFRESH_TEXT: Record<RefreshState, string> = {
  idle: '',
  checking: 'Checking for a newer list…',
  updating: 'Downloading a newer list…',
  current: 'The list is up to date.',
  updated: 'The list was updated just now.',
  failed: 'Could not check for a newer list. Using this one.',
};

/** "first 50 shown" or "51–100 shown", when not everything is on the page. */
function shown({ total, page, rows }: Found['result'], perPage: number) {
  if (total <= rows.length) return '';
  const before = (page - 1) * perPage;
  return page === 1 ? `, first ${rows.length} shown` : `, ${(before + 1).toLocaleString()}–${(before + rows.length).toLocaleString()} shown`;
}

/** How many were found, or how the drug list itself is doing. */
export function ListStatus({ found, perPage }: { found: Found | undefined; perPage: number }) {
  const { info, failed, refresh } = useDrugList();
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  if (failed) {
    return <Banner tone="danger" text="The drug list could not be loaded." action={<Button size="small" title="Try again" onPress={loadDrugList} />} />;
  }
  const searching = found !== undefined && found.query.trim() !== '';
  let text = 'Loading the drug list…';
  if (searching) {
    text = `${found.result.total.toLocaleString()} found${shown(found.result, perPage)}`;
  } else if (info) {
    const from = info.source === 'file' ? ` from your file ${info.name}` : `, list ${info.version}`;
    text = `${info.count.toLocaleString()} ${info.count === 1 ? 'drug' : 'drugs'}${from}`;
    if (found) text += `. ${found.result.total.toLocaleString()} listed${shown(found.result, perPage)}.`;
  }
  return (
    <View style={{ gap: space.s }}>
      {info?.lostFile && <Banner tone="danger" text={`Your file ${info.lostFile} could not be read. This is the list that came with the app.`} />}
      {info?.source === 'file' && <Banner tone="warning" text={`Using your file ${info.name}, not the app's drug list.`} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <View role="status" aria-live="polite" style={{ flex: 1 }}>
          <Text variant="meta" tone="inkMuted">
            {text}
          </Text>
          {!searching && REFRESH_TEXT[refresh] ? (
            <Text variant="meta" tone="inkFaint">
              {REFRESH_TEXT[refresh]}
            </Text>
          ) : null}
        </View>
        <Button
          title="Drug list"
          kind="ghost"
          size="small"
          icon="page"
          disabled={!info}
          onPress={() => {
            setUsed(true);
            setOpen(true);
          }}
        />
      </View>
      {used && (
        <Suspense fallback={null}>
          <DrugListSheet visible={open} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </View>
  );
}
