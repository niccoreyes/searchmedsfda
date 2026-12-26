import { View } from 'react-native';

import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';
import { clearPicked, showComparison, usePicked } from './compared';

/** Stays below the results while medicines are picked, so that the others can be searched for. */
export function CompareTray() {
  const styles = useStyles();
  const { length } = usePicked();
  if (!length) return null;
  return (
    <View role="group" aria-label="Medicines to compare" style={styles.tray}>
      <Text variant="label" style={styles.words}>
        {length === 1 ? '1 picked. Pick another to compare.' : `${length} picked to compare`}
      </Text>
      <Button title="Clear" label="Clear the medicines to compare" kind="ghost" size="small" onPress={clearPicked} />
      <Button title="Compare" label={`Compare ${length} medicines`} kind="primary" size="small" icon="compare" disabled={length < 2} onPress={showComparison} />
    </View>
  );
}

const useStyles = themed((c) => ({
  tray: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.l, paddingVertical: space.s, borderTopWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  words: { flex: 1 },
}));
