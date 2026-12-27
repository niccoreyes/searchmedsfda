import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, View } from 'react-native';

import { observable } from '../observable';
import { Button, IconButton } from './Button';
import { Emblem } from './Emblem';
import { useKeyboardHeight } from './keyboard';
import { Text } from './Text';
import { useReducedMotion } from './useReducedMotion';
import { elevation, radius, space, themed } from './tokens';

export interface SnackbarMessage {
  text: string;
  tone?: 'success' | 'danger' | 'info';
  /** For example Undo. */
  action?: { title: string; onPress: () => void };
  /** For a message with more than one way on. It slides in, and with a screen reader it waits for an answer. */
  choices?: { title: string; onPress: () => void }[];
  /** When it goes in any way. */
  onGone?: () => void;
  /** Until somebody has dealt with it: not timed, and kept on other screens. */
  stays?: boolean;
  /** When the reader closes it without using the action. */
  onClose?: () => void;
}

const SHOWN_FOR = 5000;
const WITH_ACTION = 10_000;
const WITH_CHOICES = 15_000;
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
  const before = current.get();
  current.set(message);
  if (before !== message) before?.onGone?.();
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message.text);
}
/** With a message, only if it is still that one. */
export function hideSnackbar(only?: SnackbarMessage) {
  const shown = current.get();
  if (!shown || (only && shown !== only)) return;
  current.set(undefined);
  shown.onGone?.();
}
export const hasMessage = () => current.get() !== undefined;
/** When another screen opens. One that came up together with that screen belongs to it. */
export function leaveMessage() {
  if (!current.get()?.stays && Date.now() - since > 500) hideSnackbar();
}

/** Browsers do not say so. */
function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    AccessibilityInfo.isScreenReaderEnabled().then(setOn, () => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => subscription.remove();
  }, []);
  return on;
}

/** Up from the edge below, unless the person asked for less movement. */
function useSlide(message: SnackbarMessage | undefined) {
  const reduced = useReducedMotion();
  const place = useMemo(() => new Animated.Value(0), []);
  useEffect(() => {
    if (!message?.choices || reduced) return place.setValue(1);
    place.setValue(0);
    const move = Animated.timing(place, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' });
    move.start();
    return () => move.stop();
  }, [message, reduced, place]);
  return { opacity: place, transform: [{ translateY: place.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] };
}

/** The app shell holds the only one. Screen readers hear changes because this view is always there. */
export function SnackbarHost() {
  const message = current.use((message) => message);
  /** Time stands still while somebody is at it. */
  const [held, setHeld] = useState(false);
  useEffect(() => setHeld(false), [message]);
  const listened = useScreenReader();
  const slide = useSlide(message);
  const bar = barHeight.use((height) => height);
  const keyboard = useKeyboardHeight();
  // On iPhone the keyboard lies over the screen; elsewhere the screen shrinks above it.
  const bottom = Math.max(bar, Platform.OS === 'ios' ? keyboard : 0) + space.m;
  const styles = useStyles();

  useEffect(() => {
    if (!message || message.stays || held || (message.choices && listened)) return;
    const timer = setTimeout(() => hideSnackbar(message), message.choices ? WITH_CHOICES : message.action ? WITH_ACTION : SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [message, held, listened]);
  const said = spoken.use((text) => text);

  const tone = message?.tone ?? 'info';
  return (
    <View role="status" aria-live="polite" style={[styles.host, { bottom }]}>
      {message && (
        <Animated.View style={[styles.bar, message.choices && [styles.wrap, slide]]} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <Emblem icon={tone === 'success' ? 'check' : tone === 'danger' ? 'alert' : 'info'} tone={tone === 'danger' ? 'danger' : 'accent'} size={28} />
          <Text variant="label" style={[styles.text, message.choices && styles.long]}>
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
          {message.choices && (
            <View style={styles.choices}>
              {message.choices.map(({ title, onPress }) => (
                <Button
                  key={title}
                  kind="quiet"
                  title={title}
                  onPress={() => {
                    hideSnackbar();
                    onPress();
                  }}
                />
              ))}
            </View>
          )}
        </Animated.View>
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
  wrap: { flexWrap: 'wrap', width: '100%' },
  // Leaves room for the picture before it and the cross after it.
  long: { flex: 1, minWidth: 160 },
  choices: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end' },
  spoken: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
}));
