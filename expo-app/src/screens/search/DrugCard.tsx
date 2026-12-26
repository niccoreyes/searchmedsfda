import { memo } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { Button, IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { breakpoint, space, themed } from '../../ui/tokens';
import { CompareButton } from '../compare/CompareButton';
import { showDetails, tapDetails } from '../details/details';
import { DrugBadges } from './DrugBadges';
import { MainFacts, SmallFacts } from './DrugFacts';
import { DrugPrice } from './DrugPrice';
import { addLabel, detailsLabel } from './drugText';
import { takeOff, useAdded } from './useAddDrug';

export interface DrugCardProps {
  drug: Drug;
  query: string;
  onAdd: (drug: Drug) => void;
}

/** A tap anywhere on the card tells more about the drug. Only the button adds it or takes it off. Keyboards and screen readers use the buttons. */
export const DrugCard = memo(function DrugCard({ drug, query, onAdd }: DrugCardProps) {
  const styles = useStyles();
  const added = useAdded(drug);
  const narrow = useWindowDimensions().width < breakpoint.medium;
  return (
    <View role="listitem">
      <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={() => tapDetails(drug)} style={({ pressed }) => pressed && styles.pressed}>
        <Card style={styles.card}>
          <View style={styles.head}>
            <View style={styles.facts}>
              <MainFacts drug={drug} query={query} />
            </View>
            {/* Beside the name, where the badges leave room, so that a price makes no card longer. */}
            <View style={styles.side}>
              <DrugBadges drug={drug} style={styles.badges} />
              <DrugPrice drug={drug} style={styles.price} />
            </View>
          </View>
          <View style={styles.foot}>
            <View style={styles.small}>
              <SmallFacts drug={drug} />
            </View>
            <View style={styles.buttons}>
              {narrow ? (
                <IconButton icon="info" label={detailsLabel(drug)} kind="ghost" size="small" onPress={() => showDetails(drug)} />
              ) : (
                <Button title="Details" label={detailsLabel(drug)} kind="ghost" size="small" onPress={() => showDetails(drug)} />
              )}
              <CompareButton drug={drug} />
              <Button title={added ? 'Added' : 'Add to Rx'} label={addLabel(drug, added)} kind={added ? 'added' : 'primary'} size="small" {...(added && { icon: 'check' as const })} onPress={() => (added ? void takeOff(drug) : onAdd(drug))} />
            </View>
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
  side: { maxWidth: '45%', alignItems: 'flex-end', gap: space.xs },
  badges: { justifyContent: 'flex-end' },
  price: { textAlign: 'right' },
  small: { flexGrow: 1, flexShrink: 1, flexBasis: 130 },
  buttons: { flexDirection: 'row', gap: space.s, marginLeft: 'auto' },
  foot: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.m, rowGap: space.s, paddingTop: space.s, borderTopWidth: 1, borderColor: c.line },
}));
