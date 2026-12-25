import { useEffect, useId, useRef } from 'react';
import { View } from 'react-native';

import { observable } from '../observable';
import { Button } from './Button';
import { Emblem } from './Emblem';
import type { Question } from './confirm.types';
import { Heading, Text } from './Text';
import { space, useColors } from './tokens';

const open = observable<(Question & { answer: (yes: boolean) => void }) | undefined>(undefined);

/** Asks before something that cannot be undone, and resolves to the answer. */
export function confirm(question: Question): Promise<boolean> {
  open.get()?.answer(false);
  return new Promise((resolve) => {
    open.set({
      ...question,
      answer(yes) {
        open.set(undefined);
        resolve(yes);
      },
    });
  });
}

/** Takes an open question off the screen, as Cancel does. */
export const dismissQuestion = () => open.get()?.answer(false);

export function ConfirmHost() {
  const question = open.use((question) => question);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { surface, ink } = useColors();
  useEffect(() => {
    if (!question) return;
    // Cancel gets the focus either way. It is ringed only for those who came here with the keyboard.
    const byKeyboard = document.activeElement?.matches(':focus-visible') && !document.activeElement.matches('input, textarea');
    dialog.current?.showModal();
    dialog.current?.toggleAttribute('data-calm', !byKeyboard);
  }, [question]);

  if (!question) return null;
  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={question.message && `${id}-text`}
      className="sheet question"
      style={{ background: surface, color: ink }}
      onCancel={(event) => {
        event.preventDefault();
        question.answer(false);
      }}
    >
      <View style={{ padding: 20, alignItems: 'center', gap: space.s }}>
        <Emblem icon={question.icon ?? 'trash'} tone="danger" size={48} />
        <Heading id={`${id}-title`} style={{ textAlign: 'center', marginTop: space.xs }}>
          {question.title}
        </Heading>
        {question.message && (
          <Text id={`${id}-text`} variant="small" tone="inkMuted" style={{ textAlign: 'center' }}>
            {question.message}
          </Text>
        )}
        {/* Cancel comes first, so it has the focus and Enter alone changes nothing. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'stretch', gap: space.s, marginTop: space.m }}>
          <Button title="Cancel" size="large" style={HALF} onPress={() => question.answer(false)} />
          <Button title={question.confirm} kind="erase" size="large" style={HALF} onPress={() => question.answer(true)} />
        </View>
      </View>
    </dialog>
  );
}

/** Side by side while both names fit, else one above the other. */
const HALF = { flexGrow: 1, flexShrink: 1, flexBasis: 130 } as const;
