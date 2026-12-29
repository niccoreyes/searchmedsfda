import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Dimensions, PanResponder, Platform, View, type FlatList, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { Choice } from '../../ui/Choice';
import { Icon } from '../../ui/Icon';
import { REAL_KEYBOARD } from '../../ui/TextField';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';

/** Where the list around the lines is scrolled to, so that a drag can go on past the edge of the screen. */
export function useListScroll<T>() {
  const list = useRef<FlatList<T>>(null);
  const told = useRef(0);
  return useMemo(() => {
    // In browsers the events of the list are throttled, and its element always knows.
    const at = (): number => (Platform.OS === 'web' ? ((list.current?.getScrollableNode() as { scrollTop: number } | undefined)?.scrollTop ?? 0) : told.current);
    return {
      list,
      at,
      onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => void (told.current = nativeEvent.contentOffset.y),
      by: (px: number) => list.current?.scrollToOffset({ offset: Math.max(0, at() + px), animated: false }),
    };
  }, []);
}
export type ListScroll = Pick<ReturnType<typeof useListScroll>, 'at' | 'by'>;

/** This near the top or the bottom of the screen a drag scrolls. The bars of the app take up some of it. */
const EDGE = { top: 120, bottom: 170 };

/** With a mouse, Shift picks everything since the last one, as in any list on a computer. */
let shift = false;
/** Whether this press came from a finger. A laptop can have a mouse and a touch screen, and a phone can ask for the desktop site. */
let finger = false;
export const byFinger = () => !REAL_KEYBOARD || finger;
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const note = (event: PointerEvent) => {
    shift = event.shiftKey;
    finger = event.pointerType !== 'mouse';
  };
  document.addEventListener('pointerdown', note, true);
}

/** Picks lines of a list, given their keys from top to bottom: one by one, all, or by dragging along the boxes. */
export function useSelection(keys: string[], scroll: ListScroll) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Only the heights: browsers do not tell when a line moves. */
  const heights = useRef(new Map<string, number>());
  /** One drag along the boxes: what it does, and what was picked before it. */
  const drag = useRef({ from: 0, pick: true, before: picked, scrolled: 0, inside: 0, dy: 0, y: 0 });
  const scrolling = useRef<ReturnType<typeof setInterval>>(undefined);
  const last = useRef<string>(undefined);
  useEffect(() => () => clearInterval(scrolling.current), []);
  const set = (which: string[], pick: boolean, before?: ReadonlySet<string>) =>
    setPicked((now) => {
      const next = new Set(before ?? now);
      which.forEach((key) => (pick ? next.add(key) : next.delete(key)));
      return next;
    });
  /** Everything from the box the drag began on to the one under the finger becomes like the first. */
  const reach = () => {
    const { from, pick, before, scrolled, inside } = drag.current;
    const dy = drag.current.dy + scroll.at() - scrolled;
    const height = (at: number) => heights.current.get(keys[at]!) ?? TOUCH + space.m;
    let at = from;
    // Only once the finger is on a line is that line picked.
    let past = dy < 0 ? -dy - inside : dy - (height(from) - inside);
    for (const step = Math.sign(dy); past > 0 && keys[at + step] !== undefined; past -= height(at)) at += step;
    set(keys.slice(Math.min(from, at), Math.max(from, at) + 1), pick, before);
  };
  const stopScrolling = () => {
    clearInterval(scrolling.current);
    scrolling.current = undefined;
  };
  const dragTo = (dy: number, y: number) => {
    Object.assign(drag.current, { dy, y });
    reach();
    const step = () => {
      const { dy, y } = drag.current;
      if (dy < -TOUCH / 2 && y < EDGE.top) return -10;
      return dy > TOUCH / 2 && y > Dimensions.get('window').height - EDGE.bottom ? 10 : 0;
    };
    if (!step()) return stopScrolling();
    scrolling.current ??= setInterval(() => {
      scroll.by(step());
      reach();
    }, 16);
  };
  const toggle = (key: string) => {
    const [from, to] = [last.current === undefined ? -1 : keys.indexOf(last.current), keys.indexOf(key)];
    if (shift && from >= 0) set(keys.slice(Math.min(from, to), Math.max(from, to) + 1), true);
    else set([key], !picked.has(key));
    last.current = key;
  };
  return {
    picked,
    set,
    /** Begins again, with these. */
    start: (which: string[] = []) => {
      last.current = which.at(-1);
      setPicked(new Set(which));
    },
    /** What each line needs, see `SelectLine`. */
    line: (key: string): Line => ({
      picked: picked.has(key),
      onToggle: () => toggle(key),
      onHeight: (height) => heights.current.set(key, height),
      onDragStart: (inside) => {
        const ranged = shift && last.current !== undefined;
        drag.current = { from: keys.indexOf(key), pick: ranged || !picked.has(key), before: picked, scrolled: scroll.at(), inside, dy: 0, y: 0 };
        toggle(key);
      },
      onDrag: dragTo,
      onDragEnd: stopScrolling,
    }),
  };
}

export interface Line {
  picked: boolean;
  onToggle: () => void;
  onHeight: (height: number) => void;
  /** How far below the top of the line the finger came down. */
  onDragStart: (inside: number) => void;
  /** How far, and where on the screen the finger is. */
  onDrag: (dy: number, y: number) => void;
  onDragEnd: () => void;
}

/** A box and what it is for. The line around it reports its height to `onHeight`. */
export function SelectLine({ label, line, children }: { label: string; line: Line; children: ReactNode }) {
  const styles = useStyles();
  const call = useRef(line);
  call.current = line;
  const boxes = useMemo(() => {
    let began = 0;
    const follow = (y: number) => {
      // A hand is never quite still, and a tap has done its work already.
      if (Math.abs(y - began) > 6) call.current.onDrag(y - began, y);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: ({ nativeEvent }) => {
        began = nativeEvent.pageY;
        call.current.onDragStart(nativeEvent.locationY);
      },
      onPanResponderMove: ({ nativeEvent }) => follow(nativeEvent.pageY),
      onPanResponderRelease: ({ nativeEvent }) => {
        // Two moves in one millisecond count as one, so after a quick drag the end of it is still missing.
        follow(nativeEvent.pageY);
        call.current.onDragEnd();
      },
      onPanResponderTerminate: () => call.current.onDragEnd(),
    });
  }, []);
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Choice type="checkbox" label={label} checked={line.picked} onPress={line.onToggle} style={styles.choice}>
        <Box state={line.picked ? 'all' : 'none'} />
        {children}
      </Choice>
      {/* Over the box: a touch there selects, and dragging on selects the lines it passes. Keys and screen readers use the choice below it. */}
      <View {...boxes.panHandlers} {...noText} aria-hidden importantForAccessibility="no-hide-descendants" style={styles.boxes} />
    </View>
  );
}

export function SelectAll({ label, state, onPress, children }: { label: string; state: 'all' | 'some' | 'none'; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Choice type="checkbox" label={label} checked={state === 'all'} mixed={state === 'some'} onPress={onPress} style={styles.choice}>
      <Box state={state} />
      {children}
    </Choice>
  );
}

/** With a mouse: a box on what is not a line yet. Pressing it begins the selecting with this one. */
export function StartSelecting({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Choice type="checkbox" label={label} checked={false} onPress={onPress} height={24} style={{ alignItems: 'center', height: 24 }}>
      <Box state="none" />
    </Choice>
  );
}

/** A mouse that is dragged would also select the text it passes, all over the screen. */
const noText: object = Platform.OS === 'web' ? { onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault() } : {};

function Box({ state }: { state: 'all' | 'some' | 'none' }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={styles.boxRoom}>
      <View style={[styles.box, state !== 'none' && styles.boxChosen]}>{state !== 'none' && <Icon name={state === 'all' ? 'check' : 'minus'} size={14} color={c.onPrimary} />}</View>
    </View>
  );
}

const useStyles = themed((c) => ({
  choice: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH },
  boxes: { position: 'absolute', left: 0, top: -space.xs, bottom: -space.xs, width: TOUCH, zIndex: 2, ...(Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'pointer' } as object) : {}) },
  boxRoom: { width: 20 + space.m },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: radius.small, borderWidth: 1, borderColor: c.edge, backgroundColor: c.surface },
  boxChosen: { borderColor: c.primary, backgroundColor: c.primary },
}));
