import { View } from 'react-native';

import { Choice } from './Choice';
import { FieldLabel } from './FieldShell';
import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { elevation, HEIGHT, radius, space, themed, useColors } from './tokens';

export interface Option<T extends string> {
  value: T;
  title: string;
  icon?: IconName;
}

interface SegmentedProps<T extends string> {
  id: string;
  label: string;
  hideLabel?: boolean;
  /** As high as a field, or slimmer beside a line of text. */
  size?: 'field' | 'small';
  /** Shows only the icons. */
  brief?: boolean;
  options: readonly Option<T>[];
  value: T | '';
  onChange: (value: T) => void;
}

/** One of two to four short choices, all in view. Use `Select` for more. */
export function Segmented<T extends string>({ id, label, hideLabel, size = 'field', brief, options, value, onChange }: SegmentedProps<T>) {
  const styles = useStyles();
  const c = useColors();
  const height = size === 'field' ? HEIGHT.large : HEIGHT.small + 4;
  return (
    <View role="radiogroup" aria-label={label}>
      {!hideLabel && <FieldLabel>{label}</FieldLabel>}
      <View style={[styles.track, { minHeight: height }]}>
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <Choice
              key={option.value}
              type="radio"
              group={id}
              label={option.title}
              checked={chosen}
              onPress={() => onChange(option.value)}
              height={height - 6}
              style={[styles.segment, chosen && styles.chosen]}
            >
              {option.icon && <Icon name={option.icon} size={17} color={chosen ? c.accent : c.inkMuted} />}
              {(!brief || !option.icon) && (
                <Text variant="label" tone={chosen ? 'accent' : 'inkMuted'} style={styles.title}>
                  {option.title}
                </Text>
              )}
            </Choice>
          );
        })}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  track: { flexDirection: 'row', padding: 2, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.sunken },
  segment: {
    flexGrow: 1,
    paddingHorizontal: space.m,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.control - 3,
  },
  chosen: { backgroundColor: c.thumb, ...elevation.thumb },
  title: { flexShrink: 1, textAlign: 'center' },
}));
