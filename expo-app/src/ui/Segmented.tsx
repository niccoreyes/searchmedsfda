import { Platform, View } from 'react-native';

import { Choice } from './Choice';
import { FieldLabel } from './FieldShell';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { elevation, radius, space, themed, TOUCH, useColors } from './tokens';

export interface Option<T extends string> {
  value: T;
  title: string;
  icon?: IconName;
}

interface SegmentedProps<T extends string> {
  id: string;
  label: string;
  hideLabel?: boolean;
  options: readonly Option<T>[];
  value: T | '';
  onChange: (value: T) => void;
}

/** One of two to four short choices, all in view. Use `Select` for more. */
export function Segmented<T extends string>({ id, label, hideLabel, options, value, onChange }: SegmentedProps<T>) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View role="radiogroup" aria-label={label}>
      {!hideLabel && <FieldLabel>{label}</FieldLabel>}
      <View style={styles.track}>
        {options.map((option, index) => {
          const chosen = option.value === value;
          const icon = chosen && Platform.OS !== 'ios' ? 'check' : option.icon;
          return (
            <Choice
              key={option.value}
              type="radio"
              group={id}
              label={option.title}
              checked={chosen}
              onPress={() => onChange(option.value)}
              style={[styles.segment, index > 0 && styles.divided, chosen && styles.chosen]}
            >
              {icon && <Icon name={icon} size={18} color={chosen ? c.accent : c.inkMuted} />}
              <Text variant={chosen ? 'strong' : 'body'} tone={chosen ? 'accent' : 'ink'} style={styles.title}>
                {option.title}
              </Text>
            </Choice>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  track: {
    flexDirection: 'row',
    minHeight: TOUCH + 2,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: c.edge,
    backgroundColor: c.sunken,
  },
  segment: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: TOUCH,
    paddingHorizontal: space.s,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    borderRadius: radius.control - 1,
  },
  divided: Platform.OS === 'ios' ? {} : { borderLeftWidth: 1, borderColor: c.edge, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  chosen: Platform.select({
    ios: { backgroundColor: c.surface, margin: 2, minHeight: TOUCH - 4, ...elevation.card },
    default: { backgroundColor: c.accentSoft, outlineWidth: 1, outlineStyle: 'solid', outlineColor: c.accent },
  }),
  title: { flexShrink: 1, textAlign: 'center' },
}));
