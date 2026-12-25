import { useEffect } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { observable } from '../observable';
import { Button, IconButton } from './Button';
import { Emblem } from './Emblem';
import { useKeyboardHeight } from './keyboard';
import { Text } from './Text';
import { elevation, radius, space, themed } from './tokens';

export interface SnackbarMessage {
  text: string;
  tone?: 'success' | 'danger' | 'info';
  /** For example Undo. The message then stays until it is used, closed or replaced. */
  action?: { title: string; onPress: () => void };
  /** When the reader closes it without using the action. */
  onClose?: () => void;
}

const SHOWN_FOR = 5000;
const current = observable<SnackbarMessage | undefined>(undefined);
/** Height of the bar at the bottom of the screen, which messages must not cover. */
const barHeight = observable(0);
export const setBarHeight = barHeight.set;

/** Shows a short message at the bottom of the screen, in place of any earlier one. */
export function showSnackbar(message: SnackbarMessage) {
  current.set(message);
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message.text);
}
export const hideSnackbar = () => current.set(undefined);

/** The app shell holds the only one. Screen readers hear changes because this view is always there. */
export function SnackbarHost() {
  const message = current.use((message) => message);
  const bar = barHeight.use((height) => height);
  const keyboard = useKeyboardHeight();
  // On iPhone the keyboard lies over the screen; elsewhere the screen shrinks above it.
  const bottom = Math.max(bar, Platform.OS === 'ios' ? keyboard : 0) + space.m;
  const styles = useStyles();

  useEffect(() => {
    if (!message || message.action) return;
    const timer = setTimeout(hideSnackbar, SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [message]);

  const tone = message?.tone ?? 'info';
  return (
    <View role="status" aria-live="polite" style={[styles.host, { bottom }]}>
      {message && (
        <View style={styles.bar}>
          <Emblem icon={tone === 'success' ? 'check' : tone === 'danger' ? 'alert' : 'info'} tone={tone === 'danger' ? 'danger' : 'accent'} size={28} />
          {/* Long medicine names must not cover the form. Errors are always shown in full. */}
          <Text variant="label" style={styles.text} numberOfLines={tone === 'success' ? 2 : undefined}>
            {message.text}
          </Text>
          {message.action && (
            <Button
              kind="quiet"
              title={message.action.title}
              onPress={() => {
                const { onPress } = message.action!;
                hideSnackbar();
                onPress();
              }}
            />
          )}
          <IconButton plain kind="ghost" size="small" icon="close" label="Close message" onPress={() => {
            hideSnackbar();
            message.onClose?.();
          }} />
        </View>
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  host: { position: 'absolute', left: space.l, right: space.l, alignItems: 'center', pointerEvents: 'box-none' },
  bar: {
    maxWidth: 520,
    minWidth: 280,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: space.m,
    paddingRight: space.s,
    paddingVertical: space.s,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    ...elevation.floating,
  },
  text: { flex: 1 },
}));
