import { useEffect, useId, useRef } from 'react';
import { View } from 'react-native';

import { observable } from '../observable';
import { Button } from './Button';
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
    if (question) dialog.current?.showModal();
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
      <View style={{ padding: space.xl, gap: space.m }}>
        <Heading id={`${id}-title`}>{question.title}</Heading>
        {question.message && <Text id={`${id}-text`}>{question.message}</Text>}
        {/* Cancel comes first, so it has the focus and Enter alone changes nothing. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space.s, marginTop: space.s }}>
          <Button title="Cancel" onPress={() => question.answer(false)} />
          <Button title={question.confirm} kind="danger" onPress={() => question.answer(true)} />
        </View>
      </View>
    </dialog>
  );
}
