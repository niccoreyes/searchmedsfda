import { View } from 'react-native';

import { Choice } from './Choice';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { HEIGHT, radius, space, themed, useColors } from './tokens';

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
    <Choice type="checkbox" label={label} checked={selected} onPress={() => onChange(!selected)} height={HEIGHT.small} style={[styles.chip, selected && styles.selected]}>
      <Icon name={icons[selected ? 1 : 0]} size={16} color={selected ? c.accent : c.inkFaint} />
      <Text variant="label" tone={selected ? 'accent' : 'inkButton'}>
        {title}
      </Text>
    </Choice>
  );
}

const useStyles = themed((c) => ({
  chip: {
    minHeight: HEIGHT.small,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.sunken,
  },
  selected: { backgroundColor: c.accentSoft, borderColor: c.accentLine },
}));
