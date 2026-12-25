import { useMemo } from 'react';
import { View } from 'react-native';

import { useForm } from '../../form';
import type { Catalogue, LabTest } from '../../labs/catalogue';
import { matchPackage } from '../../labs/packages';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Emblem } from '../../ui/Emblem';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { addPackage } from './addLabs';

const names = (tests: LabTest[]) => tests.map((test) => test.short).join(', ');

/** Says when the request comes down to a package of Hi-Precision. Never adds anything by itself. */
export function PackageHint({ catalogue }: { catalogue: Catalogue }) {
  const tests = useForm((rx) => rx.tests);
  const match = useMemo(() => matchPackage(catalogue, tests), [catalogue, tests]);
  if (!match) return null;
  const { pack, missing, imaging, beyond } = match;
  const rest = [...missing, ...imaging];
  return (
    <Card style={{ flexDirection: 'row', gap: space.m }}>
      <Emblem icon="info" tone="accent" size={28} />
      <View role="status" style={{ flex: 1, gap: space.xs }}>
        <Text variant="strong">Matches the {pack.name}</Text>
        <Text variant="small" tone="inkMuted">
          {missing.length || beyond.length ? 'Nearly the same tests as this Hi-Precision package.' : 'The same laboratory tests as this Hi-Precision package.'}
          {missing.length ? ` Not on your request: ${names(missing)}.` : ''}
          {imaging.length ? ` The package also has ${names(imaging)}.` : ''}
          {beyond.length ? ` Not in the package: ${beyond.join(', ')}.` : ''}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.m }}>
          {rest.length > 0 && <Button title="Add the rest" label={`Add the rest of the ${pack.name}`} kind="ghost" size="small" onPress={() => addPackage(pack, rest)} />}
        </View>
      </View>
    </Card>
  );
}
