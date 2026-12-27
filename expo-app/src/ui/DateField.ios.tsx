import DateTimePicker from '@react-native-community/datetimepicker';
import { View } from 'react-native';

import { fromLocalDate, toLocalDate } from '../dates';
import type { DateFieldProps } from './DateField.types';
import { FieldShell, useLabelRoom } from './FieldShell';
import { HEIGHT, useColors } from './tokens';

/** Lines the pill up with the label above it, and keeps it off the right edge of a narrow phone. */
const SHIFT = -2;

/** The system's compact picker: the date itself is the button that opens a calendar. It brings its own margin. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const { accent } = useColors();
  const room = useLabelRoom(shell.hideLabel);
  return (
    <FieldShell {...shell}>
      <View style={[{ minHeight: HEIGHT.large, alignItems: 'flex-start', justifyContent: 'center', marginLeft: SHIFT }, room]}>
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
