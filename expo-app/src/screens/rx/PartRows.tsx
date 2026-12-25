import type { ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import type { PartRow } from '../../sig/parts';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { breakpoint, space, themed } from '../../ui/tokens';

interface PartRowsProps {
  number: number;
  rows: PartRow[];
  /** The doctor's own sigs for this medicine. */
  earlier: string[];
  note?: string;
  undo?: { title: string; onPress: () => void };
  onUse: (sig: string) => void;
  onRepeat: (sig: string) => void;
}

/** Chips that build the sig. Each says where it comes from. */
export function PartRows({ number, rows, earlier, note, undo, onUse, onRepeat }: PartRowsProps) {
  const styles = useStyles();
  const first = rows[0]?.about === 'How much';
  return (
    <View role="group" aria-label={`Build sig ${number}`} style={styles.rows}>
      {earlier.length > 0 && (
        <View role="group" aria-label="From your saved prescriptions" style={styles.wrap}>
          <Text variant="small" tone="inkMuted">From your saved prescriptions</Text>
          {earlier.map((sig) => <SuggestionChip key={sig} title={sig} onPress={() => onRepeat(sig)} />)}
        </View>
      )}
      {rows.map(({ about, choices }) => (
        <Row key={about} label={first ? `${about}, common wording` : about}>
          {first && <Text variant="small" tone="inkMuted">Common wording</Text>}
          {choices.map(({ title, text }) => <SuggestionChip key={text} title={title} onPress={() => onUse(text)} />)}
        </Row>
      ))}
      {note && <Text variant="small" tone="inkMuted">{note}</Text>}
      {undo && <View style={styles.wrap}><SuggestionChip {...undo} /></View>}
    </View>
  );
}

/** One line that scrolls sideways on phones, so that the buttons below stay near. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  if (width >= breakpoint.medium) return <View role="group" aria-label={label} style={styles.wrap}>{children}</View>;
  return (
    <ScrollView horizontal role="group" aria-label={label} keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.scrolled}>
      {children}
    </ScrollView>
  );
}

const useStyles = themed(() => ({
  rows: { gap: space.s },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  // Room above and below for the part of a chip's touch area that is not drawn.
  scroll: { marginVertical: -space.s, marginHorizontal: -space.m },
  scrolled: { alignItems: 'center', gap: space.s, paddingVertical: space.s, paddingHorizontal: space.m },
}));
