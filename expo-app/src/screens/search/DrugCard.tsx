import { memo } from 'react';
import { Pressable, View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { space, themed } from '../../ui/tokens';
import { DrugBadges } from './DrugBadges';
import { MainFacts, SmallFacts } from './DrugFacts';
import { addLabel } from './drugText';
import { takeOff, useAdded } from './useAddDrug';

export interface DrugCardProps {
  drug: Drug;
  query: string;
  onAdd: (drug: Drug) => void;
}

/** A tap anywhere on the card adds the drug. Only the button takes it off again. Keyboards and screen readers use the button. */
export const DrugCard = memo(function DrugCard({ drug, query, onAdd }: DrugCardProps) {
  const styles = useStyles();
  const added = useAdded(drug);
  return (
    <View role="listitem">
      <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={() => !added && onAdd(drug)} style={({ pressed }) => pressed && styles.pressed}>
        <Card style={styles.card}>
          <View style={styles.head}>
            <View style={styles.facts}>
              <MainFacts drug={drug} query={query} />
            </View>
            <DrugBadges drug={drug} style={styles.badges} />
          </View>
          <View style={styles.foot}>
            <View style={styles.facts}>
              <SmallFacts drug={drug} />
            </View>
            <Button title={added ? 'Added' : 'Add to Rx'} label={addLabel(drug, added)} kind={added ? 'added' : 'primary'} size="small" {...(added && { icon: 'check' as const })} onPress={() => (added ? void takeOff(drug) : onAdd(drug))} />
          </View>
        </Card>
      </Pressable>
    </View>
  );
});

const useStyles = themed((c) => ({
  card: { gap: space.s },
  pressed: { opacity: 0.8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  facts: { flex: 1, minWidth: 0, gap: 2 },
  // Several badges go below each other before they squeeze the name.
  badges: { maxWidth: '45%', justifyContent: 'flex-end' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingTop: space.s, borderTopWidth: 1, borderColor: c.line },
}));
