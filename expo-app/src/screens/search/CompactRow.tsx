import { memo } from 'react';
import { View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { DrugBadges } from './DrugBadges';
import { addLabel, names } from './drugText';

/** One drug in the sortable list that stands in for the table on narrow screens. */
export const CompactRow = memo(function CompactRow({ drug, query, onAdd }: { drug: Drug; query: string; onAdd: (drug: Drug) => void }) {
  const { name, brand } = names(drug);
  return (
    <View role="listitem">
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="strong" selectable>
            <Highlighted text={name} query={query} />
            {brand ? (
              <Text tone="inkMuted">
                {'  '}
                <Highlighted text={brand} query={query} />
              </Text>
            ) : null}
          </Text>
          <Text variant="small" selectable>
            {[drug.strength, drug.form].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="caption" tone="inkMuted" selectable>
            {[drug.manufacturer, `Reg. ${drug.reg}`, drug.expiry && `Exp. ${drug.expiry}`].filter(Boolean).join(' · ')}
          </Text>
          <DrugBadges drug={drug} />
        </View>
        <IconButton icon="plus" label={addLabel(drug)} onPress={() => onAdd(drug)} />
      </Card>
    </View>
  );
});
