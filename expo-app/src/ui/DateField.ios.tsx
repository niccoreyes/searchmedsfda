import DateTimePicker from '@react-native-community/datetimepicker';
import { View } from 'react-native';

import { fromLocalDate, toLocalDate } from '../dates';
import type { DateFieldProps } from './DateField.types';
import { FieldShell } from './FieldShell';
import { TOUCH, useColors } from './tokens';

/** The system's compact picker: the date itself is the button that opens a calendar. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const { accent } = useColors();
  return (
    <FieldShell {...shell}>
      <View style={{ minHeight: TOUCH, alignItems: 'flex-start', justifyContent: 'center' }}>
        <DateTimePicker
          mode="date"
          display="compact"
          accentColor={accent}
          accessibilityLabel={shell.label}
          value={toLocalDate(value)}
          onValueChange={(_, date) => onChange(fromLocalDate(date))}
        />
      </View>
    </FieldShell>
  );
}
