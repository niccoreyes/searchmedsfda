import { useEffect, useState } from 'react';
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
  /** For example Undo. */
  action?: { title: string; onPress: () => void };
  /** Until somebody has dealt with it: not timed, and kept on other screens. */
  stays?: boolean;
  /** When the reader closes it without using the action. */
  onClose?: () => void;
}

const SHOWN_FOR = 5000;
const WITH_ACTION = 10_000;
const current = observable<SnackbarMessage | undefined>(undefined);
/** Height of the bar at the bottom of the screen, which messages must not cover. */
const barHeight = observable(0);
export const setBarHeight = barHeight.set;

/** Shows a short message at the bottom of the screen, in place of any earlier one. */
let since = 0;
/** For screen readers only, when the screen itself shows what happened. */
const spoken = observable('');
export const announce = (text: string) => {
  spoken.set(text);
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
};

export function showSnackbar(message: SnackbarMessage) {
  since = Date.now();
  current.set(message);
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message.text);
}
export const hideSnackbar = () => current.set(undefined);
/** When another screen opens. One that came up together with that screen belongs to it. */
export function leaveMessage() {
  if (!current.get()?.stays && Date.now() - since > 500) hideSnackbar();
}

/** The app shell holds the only one. Screen readers hear changes because this view is always there. */
export function SnackbarHost() {
  const message = current.use((message) => message);
  /** Time stands still while somebody is at it. */
  const [held, setHeld] = useState(false);
  useEffect(() => setHeld(false), [message]);
  const bar = barHeight.use((height) => height);
  const keyboard = useKeyboardHeight();
  // On iPhone the keyboard lies over the screen; elsewhere the screen shrinks above it.
  const bottom = Math.max(bar, Platform.OS === 'ios' ? keyboard : 0) + space.m;
  const styles = useStyles();

  useEffect(() => {
    if (!message || message.stays || held) return;
    const timer = setTimeout(hideSnackbar, message.action ? WITH_ACTION : SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [message, held]);
  const said = spoken.use((text) => text);

  const tone = message?.tone ?? 'info';
  return (
    <View role="status" aria-live="polite" style={[styles.host, { bottom }]}>
      {message && (
        <View style={styles.bar} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <Emblem icon={tone === 'success' ? 'check' : tone === 'danger' ? 'alert' : 'info'} tone={tone === 'danger' ? 'danger' : 'accent'} size={28} />
          <Text variant="label" style={styles.text} >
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
      <Text style={styles.spoken}>{said}</Text>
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
  // On phones `flex: 1` alone would keep the bar at its smallest width.
  text: Platform.OS === 'web' ? { flex: 1 } : { flexGrow: 1, flexShrink: 1 },
  spoken: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
}));
