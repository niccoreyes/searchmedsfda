import { createContext, useContext, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { Icon } from './Icon';
import { Label } from './Label';
import { Text } from './Text';
import { HEIGHT, inputText, inset, radius, space, themed, useColors } from './tokens';

export interface FieldShellProps {
  id: string;
  /** What the field is called, also when spoken. */
  label: string;
  /** Shown instead of `label` where the surroundings say the rest. Must be part of it. */
  shortLabel?: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  box?: StyleProp<ViewStyle>;
}

const Group = createContext(false);

/**
 * Fields that belong together, as one panel divided by thin lines. They sit side by side while each
 * keeps the width asked for in its `box`, which must be able to grow so that no gap is left.
 */
export function FieldGroup({ children }: { children: ReactNode }) {
  const styles = useFieldStyles();
  return (
    <Group.Provider value>
      <View style={[fieldRow, styles.group]} {...data('fieldgroup')}>
        {children}
      </View>
    </Group.Provider>
  );
}
/** A line of a `FieldGroup` that holds something else, such as a heading or buttons. */
export function GroupLine({ style, ...props }: ViewProps) {
  const styles = useFieldStyles();
  return <View style={[styles.inGroup, styles.line, style]} {...props} />;
}

/** For fields within a group that share a line. The line colour shows through the gaps. */
export const fieldRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 1 } as const;

const data = (name: string, value = '') => ({ dataSet: { [name]: value } }) as object;

interface ShellProps extends FieldShellProps {
  /** On phones; the browser page draws its own ring, see `public/index.html`. */
  focused?: boolean;
  /** For a group of choices, where each choice shows the ring. */
  ring?: boolean;
  children: ReactNode;
}

/** The frame of a field with its label inside, and the hint or error below. */
export function FieldShell({ id, label, shortLabel, hideLabel, hint, error, box, focused, ring = true, children }: ShellProps) {
  const styles = useFieldStyles();
  const c = useColors();
  const group = useContext(Group);
  const note = error ? (
    <View id={`${id}-note`} role="alert" style={[NOTE, group && styles.inside]}>
      <Icon name="alert" size={16} color={c.danger} />
      <Text variant="small" tone="danger" style={{ flexShrink: 1 }}>
        <Text variant="small" tone="danger" style={{ fontWeight: '700' }}>Fix: </Text>
        {error}
      </Text>
    </View>
  ) : hint ? (
    <Text id={`${id}-note`} variant="small" tone="inkMuted" style={[NOTE, group && styles.inside]}>
      {hint}
    </Text>
  ) : null;
  return (
    <View style={[group && styles.inGroup, box]}>
      <View style={[styles.frame, group ? styles.cell : styles.alone, error ? styles.invalid : null]} {...data('field')} {...(ring && data('focusring', 'field'))}>
        {children}
        {!hideLabel && (
          <View style={styles.label}>
            <Label htmlFor={id}>{shortLabel ?? label}</Label>
          </View>
        )}
        {focused && Platform.OS !== 'web' && <View style={styles.focused} />}
      </View>
      {note}
    </View>
  );
}

const NOTE = { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs } as const;

/** A label above something that is not a field, such as a group of buttons. */
export const FieldLabel = ({ children }: { children: string }) => (
  <Text variant="label" tone="inkMuted" style={{ marginBottom: space.xs }} aria-hidden>
    {children}
  </Text>
);

/** Room for the label above the text of a field. It grows with the reader's text size. */
export function useLabelRoom(hideLabel = false) {
  const { fontScale } = useWindowDimensions();
  if (hideLabel) return null;
  return { minHeight: HEIGHT.field, paddingTop: Platform.OS === 'web' ? ('1.4375rem' as unknown as number) : 7 + 16 * fontScale, paddingBottom: 5 };
}

/** For a field of up to three lines. Text that scrolls must not pass under the label, as it does in padding. */
export function useGrowRoom() {
  const { fontScale } = useWindowDimensions();
  if (Platform.OS !== 'web') {
    const label = 7 + 16 * fontScale;
    return { marginTop: label, paddingTop: 0, minHeight: HEIGHT.field - label, maxHeight: 5 + 62 * fontScale };
  }
  const rem = (size: number) => `${size}rem` as unknown as number;
  return { paddingTop: 0, borderTopWidth: rem(1.4375), borderColor: 'transparent', borderStyle: 'solid' as const, lineHeight: rem(1.25), maxHeight: rem(5.5) };
}

/** A field has a one-point border, so its words end up where all others start. */
const WORDS = inset - 1;

export const useFieldStyles = themed((c) => ({
  group: { overflow: 'hidden', borderWidth: 1, borderColor: c.line, borderRadius: radius.card, backgroundColor: c.line },
  line: { flexBasis: '100%', paddingHorizontal: WORDS, paddingVertical: space.s },
  inGroup: { backgroundColor: c.surface },
  frame: { flexDirection: 'row', alignItems: 'stretch' },
  cell: { flexGrow: 1 },
  alone: { borderWidth: 1, borderColor: c.line, borderRadius: radius.control, backgroundColor: c.surface },
  label: { position: 'absolute', top: 6, left: WORDS, right: space.s, pointerEvents: 'none' },
  inside: { marginTop: 0, paddingHorizontal: WORDS, paddingBottom: space.s },
  focused: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderWidth: 2, borderColor: c.accent, borderRadius: radius.control - 1, pointerEvents: 'none' },
  invalid: { borderColor: c.danger },
  icon: { paddingLeft: WORDS, justifyContent: 'center' },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: HEIGHT.large - 2,
    paddingHorizontal: WORDS,
    paddingVertical: space.s,
    color: c.ink,
    borderWidth: 0,
    borderRadius: radius.control - 1,
    backgroundColor: 'transparent',
    ...inputText,
  },
  /** A field that is pressed rather than typed in. */
  press: { flex: 1, minHeight: HEIGHT.large - 2, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: WORDS },
  /** Several lines are allowed, one is in use. */
  low: { textAlignVertical: 'center', paddingVertical: 11 },
  tall: { minHeight: 72, textAlignVertical: 'top', paddingVertical: space.m },
}));
