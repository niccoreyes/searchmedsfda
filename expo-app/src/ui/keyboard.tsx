import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform } from 'react-native';

/** Android no longer shrinks the window for the keyboard, so the screen gives up that space here. */
export function KeyboardSpace({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior="padding"
      // On iOS the form's scroll view makes room by itself.
      enabled={Platform.OS === 'android'}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/** Height of the keyboard while it is up, otherwise 0. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (event) => setHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return height;
}

let waiting: { remove: () => void } | undefined;
/** Runs at once when the keyboard is up already, otherwise after it has come. With a real keyboard it never comes. Only the last one waits. */
export function whenKeyboardIsUp(run: (top: number) => void): void {
  waiting?.remove();
  waiting = undefined;
  const now = Keyboard.isVisible() ? Keyboard.metrics() : undefined;
  if (now) return run(now.screenY);
  waiting = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
    waiting?.remove();
    waiting = undefined;
    // The screen has made room by the next frame.
    requestAnimationFrame(() => run(endCoordinates.screenY));
  });
}

/** For a list: dragging it puts the keyboard away. */
export const DISMISS_ON_DRAG = { keyboardDismissMode: 'on-drag' } as const;
/** For a form, whose buttons at the bottom are under the keyboard of a phone. In browsers the page shrinks above it. */
export const PUT_AWAY = DISMISS_ON_DRAG;
