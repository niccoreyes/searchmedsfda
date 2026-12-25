import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { quantityFor, type QuantityIdea } from '../../sig/quantity';
import type { Reading } from '../../sig/sig';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';

/** How long typing has to rest, so that a half-written sig does not make chips come and go. */
const REST = 350;

/** What a chip put into the field, and for which sig, strength and form. */
interface Used {
  about: string;
  from: string;
  to: string;
  earlier?: Used;
}

export interface QuantityField {
  value: string;
  strength: string;
  onChange: (quantity: string) => void;
}

/**
 * Suggestions for the quantity, worked out from the sig in full words. They show while the field is
 * empty, and when the sig or the medicine changes after a chip filled it. What the doctor typed is left alone.
 */
export function useQuantitySuggestions({ value, strength, onChange }: QuantityField, sig: string, form: string, reading: Reading | undefined) {
  const [used, setUsed] = useState<Used>();
  const [rested, setRested] = useState(sig);
  const styles = useStyles();
  useEffect(() => {
    const timer = setTimeout(() => setRested(sig), REST);
    return () => clearTimeout(timer);
  }, [sig]);

  const unsettled = Boolean(reading?.choices.length);
  const full = reading?.text;
  const ideas = useMemo(() => {
    if (unsettled) return [];
    const typed = quantityFor({ words: rested, strength, form });
    return typed.length || full === undefined ? typed : quantityFor({ words: full, strength, form });
  }, [rested, full, unsettled, strength, form]);

  const about = [sig, strength, form].join('\n');
  const ours = used !== undefined && used.to === value;
  // Once the doctor types a quantity, it is theirs, even if it is the same number later.
  useEffect(() => {
    if (used && used.to !== value) setUsed(undefined);
  }, [used, value]);
  const outdated = ours && rested === sig && used.about !== about && !ideas.some(({ quantity }) => quantity === value);
  const offered = rested === sig && (!value.trim() || outdated) ? ideas : [];
  if (!offered.length && !ours) return null;

  const use = (quantity: string) => {
    setUsed({ about, from: value, to: quantity, earlier: ours ? used : undefined });
    onChange(quantity);
  };
  const chip = ({ kind, quantity, title, why }: QuantityIdea) => {
    if (quantity === undefined) return <Text key={title} variant="small" tone="inkMuted">{`${title}, ${why}`}</Text>;
    const label = kind === 'days' ? `Quantity ${title}, ${why}` : `${title}, ${why}`;
    return <SuggestionChip key={title} title={title} note={kind === 'sig' ? why : undefined} label={label} onPress={() => use(quantity)} />;
  };
  return (
    <View role="group" aria-label="Suggested quantity" style={styles.line}>
      {outdated && <Text variant="small" tone="inkMuted">{`Quantity ${value} was for the ${used.about.startsWith(`${sig}\n`) ? 'medicine as it was' : 'earlier sig'}.`}</Text>}
      {offered[0]?.kind === 'days' && <Text variant="small" tone="inkMuted">{`Quantity at ${offered[0].why}`}</Text>}
      {offered.map(chip)}
      {ours && (
        <SuggestionChip
          title={used.from.trim() ? `Back to quantity “${used.from}”` : `Clear quantity “${used.to}”`}
          onPress={() => {
            setUsed(used.earlier);
            onChange(used.from);
          }}
        />
      )}
    </View>
  );
}

const useStyles = themed(() => ({
  line: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
}));
