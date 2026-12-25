import { View, type ViewStyle } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { expiresSoon } from '../../drugs/query';
import { Badge } from '../../ui/Badge';
import { space } from '../../ui/tokens';

export function ClassBadge({ classification }: { classification: string }) {
  const text = classification.toLowerCase();
  if (!text || text.includes('human drug')) return null;
  if (text.includes('rx')) return <Badge text="Rx" tone="warning" />;
  if (text.includes('over-the-counter')) return <Badge text="OTC" tone="success" />;
  if (text.includes('household')) return <Badge text="Household remedy" tone="info" />;
  return <Badge text={classification} />;
}

export const GamotBadge = ({ drug }: { drug: Drug }) => (drug.gamot ? <Badge text="GAMOT" title="On the PhilHealth YAKAP GAMOT list" tone="info" /> : null);

export const ExpiryBadge = ({ drug }: { drug: Drug }) => (expiresSoon(drug) ? <Badge text="Expiring soon" tone="warning" /> : null);

export const DrugBadges = ({ drug, style }: { drug: Drug; style?: ViewStyle }) => (
  <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }, style]}>
    <ClassBadge classification={drug.classification} />
    <GamotBadge drug={drug} />
    <ExpiryBadge drug={drug} />
  </View>
);
