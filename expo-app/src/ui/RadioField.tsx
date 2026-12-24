import { View } from 'react-native';

import { Choice } from './Choice';
import { FieldShell, useLabelRoom, type FieldShellProps } from './FieldShell';
import { Text } from './Text';
import { radius, space, themed } from './tokens';

interface RadioFieldProps<T extends string> extends Omit<FieldShellProps, 'hideLabel'> {
  options: readonly { value: T; title: string }[];
  value: T | '';
  onChange: (value: T) => void;
}

/** One of two or three short choices, as a field among fields. */
export function RadioField<T extends string>({ options, value, onChange, ...shell }: RadioFieldProps<T>) {
  const styles = useStyles();
  const room = useLabelRoom();
  return (
    <FieldShell ring={false} {...shell}>
      <View role="radiogroup" aria-label={shell.label} style={styles.choices}>
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <Choice key={option.value} type="radio" group={shell.id} label={option.title} checked={chosen} onPress={() => onChange(option.value)} style={[styles.choice, room]}>
              <View style={[styles.circle, chosen && styles.chosen]}>{chosen && <View style={styles.dot} />}</View>
              <Text>{option.title}</Text>
            </Choice>
          );
        })}
      </View>
    </FieldShell>
  );
}

const useStyles = themed((c) => ({
  choices: { flex: 1, flexDirection: 'row' },
  choice: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.s - 2, paddingHorizontal: space.m },
  circle: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.edge, borderRadius: radius.full },
  chosen: { borderColor: c.accent },
  dot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: c.accent },
}));
