import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { useSigReading } from '../../sig/useSigReading';
import { GroupLine } from '../../ui/FieldShell';
import { Icon } from '../../ui/Icon';
import { slop } from '../../ui/slop';
import { Text } from '../../ui/Text';
import type { TextFieldProps } from '../../ui/TextField';
import { HEIGHT, radius, space, themed, useColors } from '../../ui/tokens';

interface SigSuggestionsProps {
  number: number;
  sig: string;
  generic: string;
  form: string;
  onChange: (sig: string) => void;
}

/**
 * Suggestions for the sig, in a line of their own under the fields. The typed text never changes by
 * itself: a chip or Enter puts the full words in, and one more chip takes them out again.
 */
export function useSigSuggestions({ number, sig, generic, form, onChange }: SigSuggestionsProps) {
  // Only what is typed here is read, not a sig that was saved or copied.
  const [typed, setTyped] = useState<string>();
  const [used, setUsed] = useState<{ from: string; to: string }>();
  const reading = useSigReading(sig, generic, form, typed === sig);
  const styles = useStyles();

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
  const any = back !== undefined || full !== undefined || reading?.choices.length || reading?.endings.length;
  const line = (
    <View aria-live="polite" {...(any && { role: 'group', 'aria-label': `Suggestions for sig ${number}` })} style={any ? styles.full : styles.none}>
      {any ? (
        <GroupLine style={styles.line}>
          {reading?.choices.map(({ typed, labels }) => (
            <View key={typed} style={styles.choice}>
              <Text variant="small" tone="inkMuted">{`${typed.toUpperCase()} is`}</Text>
              {labels.map((label) => (
                <SigChip key={label} title={label} label={`${typed.toUpperCase()} is ${label}`} onPress={() => reading.pick(typed, label)} />
              ))}
            </View>
          ))}
          {full !== undefined && <SigChip main title={full} label={`Use: ${full}`} onPress={() => use(full)} />}
          {reading?.endings.map(({ label, text }) => <SigChip key={label} title={label} label={`Finish with: ${label}`} onPress={() => type(text)} />)}
          {back !== undefined && <SigChip title={`Back to “${back}”`} onPress={() => { setUsed(undefined); onChange(back); }} />}
        </GroupLine>
      ) : null}
    </View>
  );
  return { fieldProps, line };
}

function SigChip({ title, label = title, main, onPress }: { title: string; label?: string; main?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <Pressable
      {...slop(HEIGHT.small)}
      role="button"
      aria-label={label}
      onPress={onPress}
      android_ripple={{ color: c.line }}
      style={({ pressed }) => [styles.chip, main && styles.main, pressed && Platform.OS !== 'android' && styles.pressed]}
    >
      {main && <Icon name="check" size={15} color={c.accent} />}
      <Text variant="label" tone={main ? 'accent' : 'inkButton'} style={{ flexShrink: 1 }}>
        {title}
      </Text>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  full: { flexBasis: '100%' },
  none: { height: 0, flexBasis: '100%', marginTop: -1 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  chip: {
    maxWidth: '100%',
    minHeight: HEIGHT.small,
    paddingHorizontal: 10,
    paddingVertical: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: HEIGHT.small / 2,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.sunken,
  },
  main: { backgroundColor: c.accentSoft, borderColor: c.accentLine },
  pressed: { backgroundColor: c.line },
}));
