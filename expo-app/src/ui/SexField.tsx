import { Pressable, StyleSheet, Text, View } from 'react-native';

import { form, useForm } from '../form';
import { colors, text } from './theme';

const CHOICES = [
  ['female', 'Female'],
  ['male', 'Male'],
] as const;

export function SexField() {
  const sex = useForm((rx) => rx.patientSex);
  return (
    <View role="radiogroup" accessibilityLabel="Sex">
      <Text style={text.label}>Sex</Text>
      <View style={styles.row}>
        {CHOICES.map(([value, title]) => {
          const chosen = sex === value;
          return (
            <Pressable
              key={value}
              role="radio"
              aria-checked={chosen}
              accessibilityLabel={title}
              onPress={() => form.update({ patientSex: value })}
              style={[styles.choice, chosen && styles.chosen]}
            >
              <Text style={[text.body, chosen && styles.chosenText]}>{title}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  choice: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.edge,
    borderRadius: 8,
    backgroundColor: colors.card,
  },
  chosen: { backgroundColor: colors.tealSoft, borderColor: colors.teal, borderWidth: 2 },
  chosenText: { color: colors.tealDark, fontWeight: '700' },
});
