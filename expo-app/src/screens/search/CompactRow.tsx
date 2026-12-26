import { memo } from 'react';
import { Pressable, View } from 'react-native';

import { IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { space } from '../../ui/tokens';
import { CompareButton } from '../compare/CompareButton';
import { showDetails, tapDetails } from '../details/details';
import { DrugBadges } from './DrugBadges';
import { MainFacts, SmallFacts } from './DrugFacts';
import type { DrugCardProps } from './DrugCard';
import { DrugPrice } from './DrugPrice';
import { addLabel, detailsLabel } from './drugText';
import { takeOff, useAdded } from './useAddDrug';

/** One drug in the sortable list that stands in for the table on narrow screens. */
export const CompactRow = memo(function CompactRow({ drug, query, onAdd }: DrugCardProps) {
  const added = useAdded(drug);
  return (
    <View role="listitem">
      <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={() => tapDetails(drug)}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.m }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <MainFacts drug={drug} query={query} />
            <DrugPrice drug={drug} />
            <SmallFacts drug={drug} />
            <DrugBadges drug={drug} />
          </View>
          <IconButton kind="ghost" size="small" icon="info" label={detailsLabel(drug)} onPress={() => showDetails(drug)} />
          <CompareButton drug={drug} />
          <IconButton kind={added ? 'added' : 'primary'} size="small" icon={added ? 'check' : 'plus'} label={addLabel(drug, added)} onPress={() => (added ? void takeOff(drug) : onAdd(drug))} />
        </Card>
      </Pressable>
    </View>
  );
});
