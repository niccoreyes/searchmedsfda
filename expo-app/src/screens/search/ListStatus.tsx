import { View } from 'react-native';

import { PAGE_SIZE, type SearchResult } from '../../drugs/engine';
import { loadDrugList, useDrugList } from '../../drugs/list';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';

/** How many were found, or how the drug list itself is doing. */
export function ListStatus({ result }: { result: SearchResult | undefined }) {
  const { info, failed } = useDrugList();
  if (failed) {
    return <Banner tone="danger" text="The drug list could not be loaded." action={<Button title="Try again" onPress={loadDrugList} />} />;
  }
  const text = !info
    ? 'Loading the drug list…'
    : result
      ? `${result.total.toLocaleString()} found${result.total > PAGE_SIZE ? `, first ${PAGE_SIZE} shown` : ''}`
      : `${info.count.toLocaleString()} drugs, list ${info.version}`;
  return (
    <View role="status" aria-live="polite">
      <Text variant="small" tone="inkMuted">
        {text}
      </Text>
    </View>
  );
}
