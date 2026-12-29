import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, View } from 'react-native';

import type { PageKind, Prescription } from '../../prescription';
import { contentsOf } from '../../save';
import { discardWaiting, showWaiting, waitingForms, type WaitingForm } from '../../store/keeping';
import { Button, IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Choice } from '../../ui/Choice';
import { Icon } from '../../ui/Icon';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { REAL_KEYBOARD } from '../../ui/TextField';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { forgetPlaces } from '../rx/place';

const tell = (error: Error) => showSnackbar({ text: error.message, tone: 'danger' });
const keyOf = ({ keys }: WaitingForm) => String(keys[0]);
const forms = (n: number) => `${n} ${n === 1 ? 'form' : 'forms'}`;

/**
 * Forms that were left without being saved. One line until the doctor asks for them. Discarding asks nothing and can
 * be undone: that is one tap for one form, and one more tap for any number of them.
 */
export function NotSaved({ onOpen }: { onOpen: (page: PageKind) => void }) {
  const waiting = waitingForms.use((value) => value);
  const list = useMemo(() => [...waiting].reverse(), [waiting]);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Only the heights: browsers do not tell when a row moves. */
  const heights = useRef(new Map<string, number>());
  /** One drag along the boxes: what it does, and what was picked before it. */
  const drag = useRef({ from: 0, pick: true, before: picked });
  if (!list.length) return null;

  const chosen = list.filter((form) => picked.has(keyOf(form)));
  const show = async (form: WaitingForm) => {
    if (!(await showWaiting(form))) return;
    forgetPlaces();
    onOpen(form.part.items.length || !form.part.tests.length ? 'rx' : 'labs');
  };
  const discard = async (which: WaitingForm[]) => {
    const undo = await discardWaiting(which);
    const gone = new Set(which.map(keyOf));
    setPicked((now) => new Set([...now].filter((key) => !gone.has(key))));
    showSnackbar({ text: `${forms(which.length)} discarded.`, action: { title: 'Undo', onPress: () => void undo().catch(tell) } });
  };
  const toggle = (key: string) => setPicked((now) => new Set(now.has(key) ? [...now].filter((one) => one !== key) : [...now, key]));
  /** Everything from the box the drag began on to the one under the finger becomes like the first. */
  const dragTo = (dy: number) => {
    const { from, pick, before } = drag.current;
    const height = (at: number) => heights.current.get(keyOf(list[at]!)) ?? TOUCH;
    let at = from;
    let past = Math.abs(dy) - height(from) / 2;
    for (const step = Math.sign(dy); past > 0 && list[at + step]; past -= height(at)) at += step;
    const [first, last] = [Math.min(from, at), Math.max(from, at)];
    const next = new Set(before);
    list.slice(first, last + 1).forEach((form) => (pick ? next.add(keyOf(form)) : next.delete(keyOf(form))));
    setPicked(next);
  };
  const dragFrom = (at: number) => {
    drag.current = { from: at, pick: !picked.has(keyOf(list[at]!)), before: picked };
    dragTo(0);
  };

  const all = chosen.length === list.length;
  return (
    <Card style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
        <View style={{ flexGrow: 1 }}>
          {open && list.length > 1 ? (
            <Choice type="checkbox" label="Select all forms not saved" checked={all} onPress={() => setPicked(all ? new Set() : new Set(list.map(keyOf)))} style={{ flexDirection: 'row', alignItems: 'center', minHeight: TOUCH }}>
              <Box state={all ? 'all' : chosen.length ? 'some' : 'none'} />
              <Text variant="small" tone="inkMuted">
                {chosen.length ? `${chosen.length} of ${list.length} selected` : `${forms(list.length)} not saved`}
              </Text>
            </Choice>
          ) : (
            <Text variant="small" tone="inkMuted">
              {forms(list.length)} not saved
            </Text>
          )}
        </View>
        {open && list.length > 1 && (
          <Button
            kind="danger"
            size="small"
            title={chosen.length && !all ? `Discard ${chosen.length}` : 'Discard all'}
            label={chosen.length && !all ? `Discard ${chosen.length} selected ${chosen.length === 1 ? 'form' : 'forms'}` : 'Discard all forms not saved'}
            onPress={() => void discard(chosen.length ? chosen : list).catch(tell)}
          />
        )}
        <Button kind="ghost" size="small" title={open ? 'Hide' : 'Show'} label={`${open ? 'Hide' : 'Show'} forms not saved`} expanded={open} onPress={() => setOpen(!open)} />
      </View>
      {open && (
        <View>
          {list.map((form, at) => (
            <Row
              key={keyOf(form)}
              form={form}
              picked={picked.has(keyOf(form))}
              alone={list.length === 1}
              onHeight={(height) => heights.current.set(keyOf(form), height)}
              onToggle={() => toggle(keyOf(form))}
              onDragStart={() => dragFrom(at)}
              onDrag={dragTo}
              onOpen={() => void show(form).catch(tell)}
              onDiscard={() => void discard([form]).catch(tell)}
            />
          ))}
        </View>
      )}
    </Card>
  );
}

interface RowProps {
  form: WaitingForm;
  picked: boolean;
  /** With one form there is nothing to select. */
  alone: boolean;
  onHeight: (height: number) => void;
  onToggle: () => void;
  onDragStart: () => void;
  onDrag: (dy: number) => void;
  onOpen: () => void;
  onDiscard: () => void;
}

/** How far to the left a row has to be moved to be discarded. */
const FAR = 110;

function Row({ form, picked, alone, onHeight, onToggle, onOpen, onDiscard, ...drag }: RowProps) {
  const styles = useStyles();
  const { patientName, day } = form.part;
  const name = patientName.trim() || 'No name';
  const [x] = useState(() => new Animated.Value(0));
  const call = useRef({ ...drag, onDiscard });
  call.current = { ...drag, onDiscard };

  const [swipe, boxes] = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, bounciness: 0, useNativeDriver: false }).start();
    return [
      // With a mouse there is the button, and a drag would get in the way of it.
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => !REAL_KEYBOARD && dx < -12 && -dx > 2 * Math.abs(dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, { dx }) => x.setValue(Math.min(0, dx)),
        onPanResponderRelease: (_, { dx }) => {
          if (dx < -FAR) call.current.onDiscard();
          back();
        },
        onPanResponderTerminate: back,
      }),
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => call.current.onDragStart(),
        onPanResponderMove: (_, { dy }) => call.current.onDrag(dy),
      }),
    ];
  }, [x]);

  const about = (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text variant="small">{name}</Text>
      <Text variant="small" tone="inkMuted">
        {[day, contentsOf(form.part as Prescription)].filter(Boolean).join(' · ')}
      </Text>
    </View>
  );
  return (
    <View style={styles.row} onLayout={({ nativeEvent }) => onHeight(nativeEvent.layout.height)}>
      <Animated.View aria-hidden style={[styles.behind, { opacity: x.interpolate({ inputRange: [-24, 0], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
        <Text variant="smallButton" tone="danger">
          Discard
        </Text>
      </Animated.View>
      <Animated.View {...swipe.panHandlers} style={[styles.front, picked && styles.picked, { transform: [{ translateX: x }] }]}>
        {alone ? (
          about
        ) : (
          <View style={{ flex: 1, minWidth: 0 }}>
            <Choice type="checkbox" label={`Select the form for ${name}, ${day}`} checked={picked} onPress={onToggle} style={styles.choice}>
              <Box state={picked ? 'all' : 'none'} />
              {about}
            </Choice>
            {/* Over the box: a touch there selects, and dragging on selects the rows it passes. Keys and screen readers use the choice below it. */}
            <View {...boxes.panHandlers} aria-hidden importantForAccessibility="no-hide-descendants" testID="select-drag" style={styles.boxes} />
          </View>
        )}
        <Button kind="ghost" size="small" title="Open" label={`Open the form for ${name}, ${day}`} onPress={onOpen} />
        <IconButton icon="trash" kind="danger" size="small" plain label={`Discard the form for ${name}, ${day}`} onPress={onDiscard} />
      </Animated.View>
    </View>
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

const web = (style: object) => (Platform.OS === 'web' ? style : {});
const useStyles = themed((c) => ({
  // Selecting text ends a drag.
  row: { userSelect: 'none', borderTopWidth: 1, borderColor: c.line, overflow: 'hidden' },
  behind: { position: 'absolute', top: 0, bottom: 0, right: 0, left: 0, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: space.l, backgroundColor: c.dangerSoft },
  front: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.xs, minHeight: TOUCH + space.m, backgroundColor: c.surface, ...web({ touchAction: 'pan-y' }) },
  picked: { backgroundColor: c.accentSoft },
  choice: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH },
  boxes: { position: 'absolute', left: 0, top: -space.xs, bottom: -space.xs, width: TOUCH, zIndex: 2, ...web({ touchAction: 'none', cursor: 'pointer' }) },
  boxRoom: { width: 20 + space.m },
  box: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', borderRadius: radius.small, borderWidth: 1, borderColor: c.edge, backgroundColor: c.surface },
  boxChosen: { borderColor: c.primary, backgroundColor: c.primary },
}));
