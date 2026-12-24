import { View } from 'react-native';

import { Choice } from './Choice';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { radius, space, themed, TOUCH, useColors } from './tokens';

interface ChipProps {
  title: string;
  /** The full meaning, such as "Prescription medicines only". */
  label: string;
  /** Off and on, so the state never depends on colour alone. */
  icons: [off: IconName, on: IconName];
  selected: boolean;
  onChange: (selected: boolean) => void;
}

/** Turns one filter on or off. */
export function Chip({ title, label, icons, selected, onChange }: ChipProps) {
  const styles = useStyles();
  const c = useColors();
  return (
    <Choice type="checkbox" label={label} checked={selected} onPress={() => onChange(!selected)} style={styles.target}>
      <View style={[styles.chip, selected && styles.selected]}>
        <Icon name={icons[selected ? 1 : 0]} size={18} color={selected ? c.accent : c.inkMuted} />
        <Text variant="label" tone={selected ? 'accent' : 'ink'}>
          {title}
        </Text>
      </View>
    </Choice>
  );
}

const useStyles = themed((c) => ({
  target: { minHeight: TOUCH, justifyContent: 'center', alignItems: 'center', borderRadius: radius.full },
  chip: {
    minHeight: 36,
    paddingHorizontal: space.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.edge,
    backgroundColor: c.sunken,
  },
  selected: { backgroundColor: c.accentSoft, borderColor: c.accent },
}));
