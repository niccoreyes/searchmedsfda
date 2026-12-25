import { View } from 'react-native';

import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Heading, Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { CompareButton } from '../compare/CompareButton';
import { DrugBadges } from '../search/DrugBadges';
import { MainFacts } from '../search/DrugFacts';
import { addLabel } from '../search/drugText';
import { takeOff, useAddDrug, useAdded } from '../search/useAddDrug';
import { hideDetails, justTurned, shown } from './details';
import { PricesPart } from './PricesPart';
import type { Drug } from '../../drugs/pack';

/** Everything known about one medicine, over whichever screen it was opened from. */
export function DetailsHost() {
  const now = shown.use((value) => value);
  if (!now) return null;
  const { drug, unlisted } = now;
  const facts: [string, string][] = [
    ['Maker', drug.manufacturer],
    ['Registration', drug.reg],
    ['Valid until', drug.expiry],
  ];
  return (
    <Sheet visible title="Medicine details" icon="info" onClose={() => !justTurned() && hideDetails()} footer={unlisted ? undefined : <View style={{ flexDirection: 'row', gap: space.s }}><CompareButton drug={drug} titled /><View style={{ flex: 1 }}><AddButton drug={drug} /></View></View>}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.m }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <MainFacts drug={drug} query="" />
        </View>
        <DrugBadges drug={drug} />
      </View>
      {unlisted && (
        <Text variant="small" tone="inkMuted">
          Not in the list of medicines as written here, so its class, maker and registration are not known.
        </Text>
      )}
      <PricesPart key={drug.reg + drug.brand + drug.strength} drug={drug} />
      {!unlisted && (
        <View style={{ gap: space.xs }}>
          <Heading level={3}>Registration</Heading>
          {facts.map(([name, value]) => (
            <View key={name} style={{ flexDirection: 'row', gap: space.m }}>
              <Text variant="small" tone="inkMuted" style={{ flex: 1 }}>
                {name}
              </Text>
              <Text variant="small" selectable style={{ flex: 2 }}>
                {value || 'Not in the list'}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}

function AddButton({ drug }: { drug: Drug }) {
  const added = useAdded(drug);
  const add = useAddDrug();
  // The second half of a double tap on the card can land here.
  const press = () => {
    if (justTurned()) return;
    if (added) void takeOff(drug);
    else add(drug);
  };
  return <Button title={added ? 'Added' : 'Add to Rx'} label={addLabel(drug, added)} kind={added ? 'added' : 'primary'} size="large" icon={added ? 'check' : 'plus'} onPress={press} />;
}
