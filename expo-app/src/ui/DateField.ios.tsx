import DateTimePicker from '@react-native-community/datetimepicker';
import { View } from 'react-native';

import { fromLocalDate, toLocalDate } from '../dates';
import type { DateFieldProps } from './DateField.types';
import { FieldShell, useLabelRoom } from './FieldShell';
import { space, HEIGHT, useColors } from './tokens';

/** The system's compact picker: the date itself is the button that opens a calendar. It brings its own margin. */
export function DateField({ value, onChange, ...shell }: DateFieldProps) {
  const { accent } = useColors();
  const room = useLabelRoom(shell.hideLabel);
  return (
    <FieldShell {...shell}>
      <View style={[{ minHeight: HEIGHT.large, alignItems: 'flex-start', justifyContent: 'center', marginLeft: space.xs }, room]}>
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
