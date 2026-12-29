import { useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, View } from 'react-native';

import { Choice } from '../../ui/Choice';
import { Icon } from '../../ui/Icon';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';

/** Picks lines of a list, given their keys from top to bottom: one by one, all, or by dragging along the boxes. */
export function useSelection(keys: string[]) {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Only the heights: browsers do not tell when a line moves. */
  const heights = useRef(new Map<string, number>());
  /** One drag along the boxes: what it does, and what was picked before it. */
  const drag = useRef({ from: 0, pick: true, before: picked });
  const set = (which: string[], pick: boolean, before: ReadonlySet<string> = picked) => {
    const next = new Set(before);
    which.forEach((key) => (pick ? next.add(key) : next.delete(key)));
    setPicked(next);
  };
  /** Everything from the box the drag began on to the one under the finger becomes like the first. */
  const dragTo = (dy: number) => {
    const { from, pick, before } = drag.current;
    const height = (at: number) => heights.current.get(keys[at]!) ?? TOUCH + space.m;
    let at = from;
    let past = Math.abs(dy) - height(from) / 2;
    for (const step = Math.sign(dy); past > 0 && keys[at + step] !== undefined; past -= height(at)) at += step;
    set(keys.slice(Math.min(from, at), Math.max(from, at) + 1), pick, before);
  };
  return {
    picked,
    set,
    clear: () => setPicked(new Set()),
    /** What each line needs, see `SelectLine`. */
    line: (key: string): Line => ({
      picked: picked.has(key),
      onToggle: () => set([key], !picked.has(key)),
      onHeight: (height) => heights.current.set(key, height),
      onDragStart: () => {
        drag.current = { from: keys.indexOf(key), pick: !picked.has(key), before: picked };
        dragTo(0);
      },
      onDrag: dragTo,
    }),
  };
}

export interface Line {
  picked: boolean;
  onToggle: () => void;
  onHeight: (height: number) => void;
  onDragStart: () => void;
  onDrag: (dy: number) => void;
}

/** A box and what it is for. The line around it reports its height to `onHeight`. */
export function SelectLine({ label, line, children }: { label: string; line: Line; children: ReactNode }) {
  const styles = useStyles();
  const call = useRef(line);
  call.current = line;
  const boxes = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => call.current.onDragStart(),
        onPanResponderMove: (_, { dy }) => call.current.onDrag(dy),
      }),
    [],
  );
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Choice type="checkbox" label={label} checked={line.picked} onPress={line.onToggle} style={styles.choice}>
        <Box state={line.picked ? 'all' : 'none'} />
        {children}
      </Choice>
      {/* Over the box: a touch there selects, and dragging on selects the lines it passes. Keys and screen readers use the choice below it. */}
      <View {...boxes.panHandlers} aria-hidden importantForAccessibility="no-hide-descendants" style={styles.boxes} />
    </View>
  );
}

export function SelectAll({ label, state, onPress, children }: { label: string; state: 'all' | 'some' | 'none'; onPress: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Choice type="checkbox" label={label} checked={state === 'all'} onPress={onPress} style={styles.choice}>
      <Box state={state} />
      {children}
    </Choice>
  );
}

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
