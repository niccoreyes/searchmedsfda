import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Pressable, View } from 'react-native';

import { fromLocalDate, toLocalDate } from '../dates';
import type { DateFieldProps } from './DateField.types';
import { FieldShell, useFieldStyles } from './FieldShell';
import { Icon } from './Icon';
import { Text } from './Text';
import { space, useColors } from './tokens';

/** Opens the system's calendar dialog. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const styles = useFieldStyles();
  const { inkMuted } = useColors();
  const open = () =>
    DateTimePickerAndroid.open({
      mode: 'date',
      value: toLocalDate(value),
      onValueChange: (_, date) => onChange(fromLocalDate(date)),
    });
  return (
    <FieldShell {...shell}>
      <Pressable role="button" aria-label={`${shell.label}, ${value || 'not set'}`} onPress={open} style={styles.frame}>
        <Text style={{ flex: 1, paddingHorizontal: space.m }}>{value}</Text>
        <View style={{ paddingRight: space.m }}>
          <Icon name="calendar" color={inkMuted} />
        </View>
      </Pressable>
    </FieldShell>
  );
}
