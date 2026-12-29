import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { View } from 'react-native';

import { meaningOf } from '../../fhir/dosage';
import { observable } from '../../observable';
import { nextParts } from '../../sig/parts';
import { useEarlierSigs } from '../../sig/useEarlierSigs';
import { KEEP } from '../../sig/sig';
import { useSigReading, type LookedUp } from '../../sig/useSigReading';
import { GroupLine } from '../../ui/FieldShell';
import { announce } from '../../ui/Snackbar';
import { SuggestionChip } from '../../ui/SuggestionChip';
import { Text } from '../../ui/Text';
import type { TextFieldProps } from '../../ui/TextField';
import { space, themed } from '../../ui/tokens';
import { PartRows } from './PartRows';
import { useQuantitySuggestions, type QuantityField } from './quantitySuggestions';

/** How long after the last change the line keeps its height, so that the buttons below stay put while typing. */
const SETTLE = 1000;

/** The card whose sig was changed last. Only that one, and an empty sig, shows what can come next. */
const writing = observable('');

/** What a chip put in, and what it went on from. */
interface Used {
  from: string;
  to: string;
  earlier?: Used;
}

interface SigSuggestionsProps {
  number: number;
  sig: string;
  generic: string;
  brand: string;
  form: string;
  quantity: QuantityField;
  /** What the doctor confirmed that the sig says. */
  meant?: string;
  /** Not for a device, which has no dose. */
  onMeant?: (meant: string | undefined) => void;
  onChange: (sig: string) => void;
}

/**
 * Suggestions for the sig and the quantity, in a line of their own under the fields. The typed text never changes by
 * itself: a chip or Enter puts the full words in, and one more chip takes them out again.
 */
export function useSigSuggestions({ number, sig, generic, brand, form, quantity, meant, onMeant, onChange }: SigSuggestionsProps) {
  // Only what is typed here is read, not a sig that was saved or copied.
  const [typed, setTyped] = useState<string>();
  const [used, setUsed] = useState<Used>();
  /** The sig as it was last changed here. */
  const [own, setOwn] = useState<string>();
  const id = useId();
  const here = writing.use((last) => last === id) && own === sig;
  const { strength } = quantity;
  const { rows, note } = !sig.trim() || here ? nextParts(sig, { generic: generic || brand, strength, form }) : { rows: [], note: undefined };
  const earlier = useEarlierSigs({ generic, brand, strength, form }, !sig.trim() || here).filter((text) => text.length > sig.trimStart().length && text.toLowerCase().startsWith(sig.trimStart().toLowerCase()));
  const lineBox = useRef<ComponentRef<typeof View>>(null);
  const box = useRef<ComponentRef<typeof View>>(null);
  const tapped = useRef(false);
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

  // The tapped chip is gone now, so the focus goes on to the next one.
  useLayoutEffect(() => {
    if (!tapped.current) return;
    tapped.current = false;
    (box.current as unknown as Partial<HTMLElement> | null)?.querySelector?.<HTMLElement>('button, [role="button"]')?.focus();
  }, [sig]);

  const change = (text: string) => {
    writing.set(id);
    setOwn(text);
    onChange(text);
  };
  const use = (text: string) => {
    setUsed({ from: sig, to: text, earlier: used?.to === sig ? used : undefined });
    setTyped(undefined);
    change(text);
  };
  const type = (text: string) => {
    // The layout event can still be on its way when chips came just before this letter.
    setHeight((lineBox.current as unknown as Partial<HTMLElement> | null)?.offsetHeight ?? height);
    setTyped(text);
    change(text);
  };
  const build = (text: string) => {
    tapped.current = true;
    use(text);
    announce(`Sig: ${text}`);
  };
  /** Shorthand in an earlier sig is spelled out like typed shorthand. */
  const repeat = (text: string) => {
    // What was typed stays as typed.
    const whole = sig + text.slice(sig.trimStart().length);
    build(whole);
    setTyped(whole);
  };
  const full = reading?.text;
  const fieldProps: Partial<TextFieldProps> = {
    onChangeText: type,
    ...(full !== undefined && { submitBehavior: 'submit' as const, onSubmitEditing: () => use(full) }),
  };

  const last = used?.to === sig ? used : undefined;
  const goBack = () => {
    setUsed(last!.earlier);
    change(last!.from);
  };
  /** A part or an earlier sig only added words, so taking them off is enough. */
  const added = last && last.to.startsWith(last.from) ? last.to.slice(last.from.length).trim() : undefined;
  const undo = here && added ? { title: !last!.from.trim() ? 'Clear sig' : last!.to.startsWith(`${last!.from.trimEnd()} `) ? `Undo “${added}”` : `Back to “${last!.from}”`, onPress: () => { tapped.current = true; goBack(); announce(last!.from ? `Sig: ${last!.from}` : 'Sig cleared.'); } } : undefined;
  const back = last && !added ? last.from : undefined;
  const offered = new Set(rows.flatMap(({ choices }) => choices.map(({ text }) => text)));
  const endings = reading?.endings.filter(({ text }) => !offered.has(text)) ?? [];
  const parts = rows.length > 0 || earlier.length > 0 || note !== undefined || undo !== undefined;
  // Of what is typed here, once typing rests and the shorthand is settled: one question at a time.
  const asked = meant || (onMeant && own === sig && settled === sig && !full && !reading?.choices.length ? meaningOf(sig, generic || brand, form) : undefined);
  const any = asked !== undefined || back !== undefined || full !== undefined || reading?.choices.length || reading?.lookups.length || reading?.picks.length || endings.length || quantities !== null;
  const line = (
    <View ref={lineBox} style={any || parts || held ? styles.full : styles.none} onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}>
      {any || parts || held ? (
        <GroupLine style={[styles.lines, { minHeight: held }]}>
          {/* First, because they follow the typing at once and the others come later. */}
          <View ref={box}>{parts && <PartRows {...{ number, rows, earlier, note, undo }} onUse={build} onRepeat={repeat} />}</View>
          <View aria-live="polite" {...(any && { role: 'group', 'aria-label': `Suggestions for sig ${number}` })} style={styles.line}>
            {/* Before the reading, which comes later and must not move a chip about to be tapped. */}
            {quantities}
            {reading?.picks.map(({ at, typed, label }) => (
              <SuggestionChip key={`picked ${at}`} title={`${typed.toUpperCase()}: ${label === KEEP ? 'as typed' : label}`} note="Change" label={`${typed.toUpperCase()} is ${label === KEEP ? 'kept as typed' : label}. Change`} onPress={() => reading.pick(at, undefined)} />
            ))}
            {reading?.choices.map(({ at, typed, labels }) => (
              <View key={at} style={styles.choice}>
                <Text variant="small" tone="inkMuted">{`${typed.toUpperCase()} is`}</Text>
                {labels.map((label) => (
                  <SuggestionChip key={label} title={label} label={`${typed.toUpperCase()} is ${label}`} onPress={() => reading.pick(at, label)} />
                ))}
                <SuggestionChip title="Keep as typed" label={`Keep ${typed.toUpperCase()} as typed`} onPress={() => reading.pick(at, KEEP)} />
              </View>
            ))}
            {reading?.lookups.map((lookup) => <Lookup key={`${sig} ${lookup.at}`} {...lookup} onPick={(label) => reading.pick(lookup.at, label)} />)}
            {full !== undefined && <SuggestionChip main title={full} label={`Use: ${full}`} onPress={() => use(full)} />}
            {asked !== undefined && (
              <SuggestionChip
                main={Boolean(meant)}
                title={meant ? asked : `Do you mean: ${asked}?`}
                label={meant ? `Confirmed: ${asked}. Take back` : `Do you mean: ${asked}?`}
                onPress={() => {
                  onMeant?.(meant ? undefined : asked);
                  announce(meant ? 'Taken back.' : `Confirmed: ${asked}`);
                }}
              />
            )}
            {endings.map(({ label, text }) => <SuggestionChip key={label} title={label} label={`Finish with: ${label}`} onPress={() => type(text)} />)}
            {back !== undefined && <SuggestionChip title={`Back to “${back}”`} onPress={goBack} />}
          </View>
        </GroupLine>
      ) : null}
    </View>
  );
  return { fieldProps, line };
}

/** How many more are added at a time: some abbreviations have hundreds. */
const MORE = 12;

/** An abbreviation with what it can mean. It stays as typed until one is picked. */
function Lookup({ typed, first, more, onPick }: LookedUp & { onPick: (label: string) => void }) {
  const [shown, setShown] = useState(0);
  const styles = useStyles();
  return (
    <View style={styles.choice}>
      <Text variant="small" tone="inkMuted">{`${typed.toUpperCase()} can be`}</Text>
      {[...first, ...more.slice(0, shown)].map((label) => <SuggestionChip key={label} title={label} label={`${typed.toUpperCase()} is ${label}`} onPress={() => onPick(label)} />)}
      {shown < more.length && <SuggestionChip title="More" label={`More meanings of ${typed.toUpperCase()}`} onPress={() => setShown(shown + MORE)} />}
    </View>
  );
}

const useStyles = themed(() => ({
  full: { flexBasis: '100%' },
  none: { height: 0, flexBasis: '100%', marginTop: -1 },
  lines: { gap: space.s },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
}));
