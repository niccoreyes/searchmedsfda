import { View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { expiryStatus } from '../../drugs/query';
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

export function ExpiryBadge({ drug }: { drug: Drug }) {
  const status = expiryStatus(drug);
  if (!status) return null;
  return status === 'expired' ? <Badge text="Expired" tone="danger" /> : <Badge text="Expiring soon" tone="warning" />;
}

export const DrugBadges = ({ drug }: { drug: Drug }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
    <ClassBadge classification={drug.classification} />
    <ExpiryBadge drug={drug} />
  </View>
);
