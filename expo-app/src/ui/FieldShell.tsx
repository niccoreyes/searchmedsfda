import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from './Icon';
import { Label } from './Label';
import { Text } from './Text';
import { inputText, radius, space, themed, TOUCH, useColors } from './tokens';

export interface FieldShellProps {
  id: string;
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  box?: StyleProp<ViewStyle>;
}

/** The label above a field, and the hint or error below it. */
export function FieldShell({ id, label, hideLabel, hint, error, box, children }: FieldShellProps & { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={box}>
      {!hideLabel && <Label htmlFor={id}>{label}</Label>}
      {children}
      {error ? (
        <View id={`${id}-note`} role="alert" style={note}>
          <Icon name="alert" size={16} color={c.danger} />
          <Text variant="small" tone="danger" style={{ flexShrink: 1 }}>
            {error}
          </Text>
        </View>
      ) : hint ? (
        <Text id={`${id}-note`} variant="small" tone="inkMuted" style={note}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const note = { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xs } as const;

/** A label for something that is not a single field, such as a group of choices. */
export const FieldLabel = ({ children }: { children: string }) => (
  <Text variant="label" tone="inkMuted" style={{ marginBottom: space.xs }} aria-hidden>
    {children}
  </Text>
);

export const useFieldStyles = themed((c) => ({
  frame: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.edge,
    borderRadius: radius.control,
    backgroundColor: c.surface,
  },
  focused: { borderColor: c.accent, outlineWidth: 1, outlineStyle: 'solid', outlineColor: c.accent },
  invalid: { borderColor: c.danger },
  icon: { paddingLeft: space.m },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: TOUCH - 2,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    color: c.ink,
    borderWidth: 0,
    borderRadius: radius.control,
    backgroundColor: 'transparent',
    ...inputText,
  },
  tall: { minHeight: 96, textAlignVertical: 'top', paddingVertical: space.m },
}));
