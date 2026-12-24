import { memo } from 'react';
import { View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Highlighted } from '../../ui/Highlighted';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';

interface DrugCardProps {
  drug: Drug;
  query: string;
  onAdd: (drug: Drug) => void;
}

export const DrugCard = memo(function DrugCard({ drug, query, onAdd }: DrugCardProps) {
  const styles = useStyles();
  const brand = drug.brand.toLowerCase() === 'none' ? '' : drug.brand;
  const name = drug.generic || brand;
  return (
    <View role="listitem">
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.names}>
            <Text variant="title" selectable>
              <Highlighted text={name} query={query} />
            </Text>
            {brand && brand !== name ? (
              <Text tone="inkMuted" selectable>
                <Highlighted text={brand} query={query} />
              </Text>
            ) : null}
          </View>
          <DrugClass classification={drug.classification} />
        </View>
        <Text variant="small" tone="inkMuted" selectable>
          {drug.strength && (
            <Text variant="label" style={styles.strength}>
              {drug.strength}
              {'  '}
            </Text>
          )}
          {[drug.form, drug.manufacturer].filter(Boolean).join(' · ')}
        </Text>
        <View style={styles.foot}>
          <Text variant="small" tone="inkMuted" selectable style={styles.names}>
            {`Reg. ${drug.reg}`}
            {drug.expiry ? `\nExp. ${drug.expiry}` : ''}
          </Text>
          <Button title="Add to Rx" label={`Add to Rx: ${[name, brand !== name && brand, drug.strength].filter(Boolean).join(' ')}`} kind="primary" onPress={() => onAdd(drug)} />
        </View>
      </Card>
    </View>
  );
});

function DrugClass({ classification }: { classification: string }) {
  const text = classification.toLowerCase();
  if (!text || text.includes('human drug')) return null;
  if (text.includes('rx')) return <Badge text="Rx" tone="warning" />;
  if (text.includes('over-the-counter')) return <Badge text="OTC" tone="success" />;
  if (text.includes('household')) return <Badge text="Household remedy" tone="info" />;
  return <Badge text={classification} />;
}

const useStyles = themed((c) => ({
  card: { gap: space.s },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  names: { flex: 1, minWidth: 0 },
  strength: { color: c.ink },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingTop: space.s, borderTopWidth: 1, borderColor: c.line },
}));
