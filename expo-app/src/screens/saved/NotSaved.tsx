import { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, View } from 'react-native';

import type { PageKind, Prescription } from '../../prescription';
import { contentsOf } from '../../save';
import { discardWaiting, showWaiting, waitingForms, type WaitingForm } from '../../store/keeping';
import { Button, IconButton } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Icon } from '../../ui/Icon';
import { showSnackbar, type SnackbarMessage } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { REAL_KEYBOARD } from '../../ui/TextField';
import { space, themed, TOUCH, useColors } from '../../ui/tokens';
import { forgetPlaces } from '../rx/place';
import { SelectAll, SelectLine, useSelection, type Line, type ListScroll } from './selection';

const tell = (error: Error) => showSnackbar({ text: error.message, tone: 'danger' });
const keyOf = ({ keys }: WaitingForm) => String(keys[0]);
/** What the Undo on the screen brings back: everything discarded since it came up, so that a quick second one loses nothing. */
let undoable: { count: number; ways: (() => Promise<void>)[] } | undefined;
const forms = (n: number) => `${n} ${n === 1 ? 'form' : 'forms'}`;

/**
 * Forms that were left without being saved. One line until the doctor asks for them. Discarding asks nothing and can
 * be undone: that is one tap for one form, and one more tap for any number of them.
 */
export function NotSaved({ onOpen, scroll }: { onOpen: (page: PageKind) => void; scroll: ListScroll }) {
  const waiting = waitingForms.use((value) => value);
  const list = useMemo(() => [...waiting].reverse(), [waiting]);
  const [open, setOpen] = useState(false);
  const { picked, set, line } = useSelection(list.map(keyOf), scroll);
  if (!list.length) return null;

  const chosen = list.filter((form) => picked.has(keyOf(form)));
  const show = async (form: WaitingForm) => {
    if (!(await showWaiting(form))) return;
    forgetPlaces();
    onOpen(form.part.items.length || !form.part.tests.length ? 'rx' : 'labs');
  };
  const discard = async (which: WaitingForm[]) => {
    const undo = await discardWaiting(which);
    set(which.map(keyOf), false);
    const all = { count: (undoable?.count ?? 0) + which.length, ways: [...(undoable?.ways ?? []), undo] };
    const bringBack = async () => {
      for (const way of all.ways) await way();
      showSnackbar({ text: `${forms(all.count)} brought back.`, tone: 'success' });
    };
    const message: SnackbarMessage = { text: `${forms(all.count)} discarded.`, action: { title: 'Undo', onPress: () => void bringBack().catch(tell) }, onGone: () => void (undoable === all && (undoable = undefined)) };
    undoable = all;
    showSnackbar(message);
  };
  const all = chosen.length === list.length;
  return (
    <Card style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
        <View style={{ flexGrow: 1 }}>
          {open && list.length > 1 ? (
            <SelectAll label="Select all forms not saved" state={all ? 'all' : chosen.length ? 'some' : 'none'} onPress={() => set(list.map(keyOf), !all)}>
              <Text variant="small" tone="inkMuted">
                {chosen.length ? `${chosen.length} of ${list.length} selected` : `${forms(list.length)} not saved`}
              </Text>
            </SelectAll>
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
          {list.map((form) => (
            <Row
              key={keyOf(form)}
              form={form}
              line={line(keyOf(form))}
              alone={list.length === 1}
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
  line: Line;
  /** With one form there is nothing to select. */
  alone: boolean;
  onOpen: () => void;
  onDiscard: () => void;
}

/** How far to the left a row has to be moved to be discarded. */
const FAR = 110;

function Row({ form, line, alone, onOpen, onDiscard }: RowProps) {
  const c = useColors();
  const styles = useStyles();
  const { patientName, day } = form.part;
  const name = patientName.trim() || 'No name';
  const [x] = useState(() => new Animated.Value(0));
  const call = useRef(onDiscard);
  call.current = onDiscard;

  const [far, setFar] = useState(false);
  const swipe = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, bounciness: 0, useNativeDriver: false }).start();
    // With a mouse there is the button, and a drag would get in the way of it.
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => !REAL_KEYBOARD && dx < -12 && -dx > 2 * Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => {
        x.setValue(Math.min(0, dx));
        setFar(dx < -FAR);
      },
      onPanResponderRelease: (_, { dx }) => {
        if (dx < -FAR) call.current();
        setFar(false);
        back();
      },
      onPanResponderTerminate: () => {
        setFar(false);
        back();
      },
    });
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
    <View style={styles.row} onLayout={({ nativeEvent }) => line.onHeight(nativeEvent.layout.height)}>
      <Animated.View aria-hidden style={[styles.behind, far && styles.far, { opacity: x.interpolate({ inputRange: [-24, 0], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
        <Icon name="trash" size={18} color={far ? c.dangerSoft : c.danger} />
        <Text variant="smallButton" style={{ color: far ? c.dangerSoft : c.danger }}>
          Discard
        </Text>
      </Animated.View>
      <Animated.View {...swipe.panHandlers} style={[styles.front, line.picked && styles.picked, { transform: [{ translateX: x }] }]}>
        {alone ? (
          about
        ) : (
          <SelectLine label={`Select the form for ${name}, ${day}`} line={line}>
            {about}
          </SelectLine>
        )}
        <Button kind="ghost" size="small" title="Open" label={`Open the form for ${name}, ${day}`} onPress={onOpen} />
        <IconButton icon="trash" kind="danger" size="large" plain label={`Discard the form for ${name}, ${day}`} onPress={onDiscard} />
      </Animated.View>
    </View>
  );
}

const web = (style: object) => (Platform.OS === 'web' ? style : {});
const useStyles = themed((c) => ({
  // Selecting text ends a drag.
  row: { userSelect: 'none', borderTopWidth: 1, borderColor: c.line, overflow: 'hidden' },
  behind: { position: 'absolute', top: 0, bottom: 0, right: 0, left: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: space.s, paddingHorizontal: space.l, backgroundColor: c.dangerSoft },
  // Letting go now discards.
  far: { backgroundColor: c.danger },
  front: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingVertical: space.xs, minHeight: TOUCH + space.m, backgroundColor: c.surface, ...web({ touchAction: 'pan-y' }) },
  picked: { backgroundColor: c.accentSoft },
}));
