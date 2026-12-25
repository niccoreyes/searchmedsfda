import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useSigReading } from '../../sig/useSigReading';
import { GroupLine } from '../../ui/FieldShell';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import type { TextFieldProps } from '../../ui/TextField';
import { space, themed } from '../../ui/tokens';
import { useQuantitySuggestions, type QuantityField } from './quantitySuggestions';

/** How long after the last change the line keeps its height, so that the buttons below stay put while typing. */
const SETTLE = 1000;

interface SigSuggestionsProps {
  number: number;
  sig: string;
  generic: string;
  form: string;
  quantity: QuantityField;
  onChange: (sig: string) => void;
}

/**
 * Suggestions for the sig and the quantity, in a line of their own under the fields. The typed text never changes by
 * itself: a chip or Enter puts the full words in, and one more chip takes them out again.
 */
export function useSigSuggestions({ number, sig, generic, form, quantity, onChange }: SigSuggestionsProps) {
  // Only what is typed here is read, not a sig that was saved or copied.
  const [typed, setTyped] = useState<string>();
  const [used, setUsed] = useState<{ from: string; to: string }>();
  const reading = useSigReading(sig, generic, form, typed === sig);
  const quantities = useQuantitySuggestions(quantity, sig, form, reading);
  const [settled, setSettled] = useState(sig);
  const [height, setHeight] = useState(0);
  const styles = useStyles();
  useEffect(() => {
    const timer = setTimeout(() => setSettled(sig), SETTLE);
    return () => clearTimeout(timer);
  }, [sig]);
  const held = settled === sig ? 0 : height;

  const use = (text: string) => {
    setUsed({ from: sig, to: text });
    setTyped(undefined);
    onChange(text);
  };
  const type = (text: string) => {
    setTyped(text);
    onChange(text);
  };
  const full = reading?.text;
  const fieldProps: Partial<TextFieldProps> = {
    onChangeText: type,
    ...(full !== undefined && { submitBehavior: 'submit' as const, onSubmitEditing: () => use(full) }),
  };

  const back = used?.to === sig ? used.from : undefined;
  const any = back !== undefined || full !== undefined || reading?.choices.length || reading?.endings.length || quantities !== null;
  const line = (
    <View aria-live="polite" {...(any && { role: 'group', 'aria-label': `Suggestions for sig ${number}` })} style={any || held ? styles.full : styles.none} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      {any || held ? (
        <GroupLine style={[styles.line, { minHeight: held }]}>
          {/* First, because the server's answer comes later and must not move a chip about to be tapped. */}
          {quantities}
          {reading?.choices.map(({ typed, labels }) => (
            <View key={typed} style={styles.choice}>
              <Text variant="small" tone="inkMuted">{`${typed.toUpperCase()} is`}</Text>
              {labels.map((label) => (
                <SuggestionChip key={label} title={label} label={`${typed.toUpperCase()} is ${label}`} onPress={() => reading.pick(typed, label)} />
              ))}
            </View>
          ))}
          {full !== undefined && <SuggestionChip main title={full} label={`Use: ${full}`} onPress={() => use(full)} />}
          {reading?.endings.map(({ label, text }) => <SuggestionChip key={label} title={label} label={`Finish with: ${label}`} onPress={() => type(text)} />)}
          {back !== undefined && <SuggestionChip title={`Back to “${back}”`} onPress={() => { setUsed(undefined); onChange(back); }} />}
        </GroupLine>
      ) : null}
    </View>
  );
  return { fieldProps, line };
}

const useStyles = themed(() => ({
  full: { flexBasis: '100%' },
  none: { height: 0, flexBasis: '100%', marginTop: -1 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
}));
