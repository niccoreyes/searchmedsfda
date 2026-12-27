import { Suspense, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, useWindowDimensions, View } from 'react-native';

import { movedByBrowser } from '../route';
import { moveOf, type Move, type Route } from '../route.types';
import { Text } from '../ui/Text';
import { motion, space, themed } from '../ui/tokens';
import { useReducedMotion } from '../ui/useReducedMotion';

export interface Movement {
  /** The screen on its way out, until the movement ends. Another tab has none: it takes the place at once and fades in. */
  from?: Route | undefined;
  running: boolean;
  move: Move;
  /** 0 as it starts, 1 when the new screen is in place. */
  progress: Animated.Value;
}

/** Follows the screen on show and moves from one to the next, the way phone apps do. */
export function useMovement(route: Route): Movement {
  const reduced = useReducedMotion();
  const [state, setState] = useState<Movement & { route: Route }>(() => ({ route, move: 'fade', running: false, progress: new Animated.Value(1) }));
  // Set while drawing, so the new screen is never seen in its place before it has started to move.
  if (state.route !== route) {
    const still = reduced || movedByBrowser();
    const move = moveOf(state.route, route);
    // Two forms never stand on top of each other: what one registers while it is up, the other would take away with it.
    setState({ route, move, running: !still, from: still || move === 'fade' ? undefined : state.route, progress: new Animated.Value(still ? 1 : 0) });
  }
  useLayoutEffect(() => {
    if (!state.running) return;
    const run = Animated.timing(state.progress, {
      toValue: 1,
      duration: state.move === 'fade' ? motion.fade : motion.page,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: Platform.OS !== 'web',
    });
    run.start(({ finished }) => finished && setState((now) => (now.progress === state.progress ? { ...now, from: undefined, running: false } : now)));
    return () => run.stop();
  }, [state.progress, state.running, state.move]);
  return state;
}

interface PaneProps {
  id?: string | undefined;
  visible?: boolean;
  /** Stands to the right of another screen. */
  beside?: boolean;
  movement: Movement;
  part?: 'in' | 'out' | undefined;
  children: ReactNode;
}

/** One screen of the app. It keeps the same tree whether it moves or not, so nothing typed on it is lost. */
export function Pane({ id, visible = true, beside = false, movement, part, children }: PaneProps) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const { from, move, progress, running } = movement;
  const view = useRef<ComponentRef<typeof View>>(null);
  // A screen on its way out is out of reach of the Tab key too.
  useLayoutEffect(() => {
    if (Platform.OS === 'web') (view.current as unknown as HTMLElement | null)?.toggleAttribute('inert', part === 'out');
  }, [part]);
  // Once still, the values are written out: a view does not forget by itself where an animation left it.
  const place = running && part ? movingStyle(move, part, progress, width) : STILL;
  return (
    <Animated.View
      ref={view}
      id={id}
      aria-hidden={part === 'out' || undefined}
      style={[styles.pane, beside && styles.beside, place, from && part && styles.over, part === 'out' && styles.leaving, !visible && styles.hidden]}
    >
      <Suspense fallback={<View style={{ padding: space.l }}><Text tone="inkMuted">Loading…</Text></View>}>{children}</Suspense>
    </Animated.View>
  );
}

// A browser is left with no transform at all, which would change how what is on the screen is drawn and tapped.
const STILL = Platform.OS === 'web' ? ({ opacity: 1, transform: 'none' } as const) : { opacity: 1, transform: [{ translateX: 0 }, { scale: 1 }] };

/** Pushed and popped screens slide over the one below, which gives way a little. The sides of a document move as one. Tabs fade through. */
function movingStyle(move: Move, part: 'in' | 'out', progress: Animated.Value, width: number) {
  const between = (a: number, b: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  const at = (x: number | Animated.AnimatedInterpolation<number>, opacity: number | Animated.AnimatedInterpolation<number> = 1, scale: number | Animated.AnimatedInterpolation<number> = 1) => ({
    opacity,
    transform: [{ translateX: x }, { scale }],
  });
  const entering = part === 'in';
  switch (move) {
    case 'push':
      return entering ? { ...at(between(width, 0)), zIndex: 2 } : at(between(0, -width * 0.3), between(1, 0.6));
    case 'pop':
      return entering ? at(between(-width * 0.3, 0), between(0.6, 1)) : { ...at(between(0, width)), zIndex: 2 };
    case 'forward':
      return at(entering ? between(width, 0) : between(0, -width));
    case 'backward':
      return at(entering ? between(-width, 0) : between(0, width));
    case 'fade': {
      const fade = (range: number[], values: number[]) => progress.interpolate({ inputRange: range, outputRange: values, extrapolate: 'clamp' });
      return entering ? at(0, fade([0.35, 1], [0, 1]), fade([0.35, 1], [0.96, 1])) : at(0, fade([0, 0.35], [1, 0]));
    }
  }
}

const useStyles = themed((c) => ({
  pane: { flex: 1, minWidth: 0, backgroundColor: c.page },
  beside: { borderLeftWidth: 1, borderColor: c.line },
  over: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  leaving: { pointerEvents: 'none' },
  hidden: { display: 'none' },
}));
