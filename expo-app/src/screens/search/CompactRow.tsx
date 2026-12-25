import { memo } from 'react';
import { View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { space } from '../../ui/tokens';
import { DrugBadges } from './DrugBadges';
import { MainFacts, SmallFacts } from './DrugFacts';
import { addLabel } from './drugText';

/** One drug in the sortable list that stands in for the table on narrow screens. */
export const CompactRow = memo(function CompactRow({ drug, query, onAdd }: { drug: Drug; query: string; onAdd: (drug: Drug) => void }) {
  return (
    <View role="listitem">
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <MainFacts drug={drug} query={query} />
          <SmallFacts drug={drug} />
          <DrugBadges drug={drug} />
        </View>
        <IconButton kind="primary" size="small" icon="plus" label={addLabel(drug)} onPress={() => onAdd(drug)} />
      </Card>
    </View>
  );
});
