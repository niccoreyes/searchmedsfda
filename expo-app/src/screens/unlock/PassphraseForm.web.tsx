import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { MIN_PASSPHRASE, passkeysCanUnlock } from '../../store/keys.web';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { space } from '../../ui/tokens';

/** Why a new passphrase cannot be used yet, for each of its two fields. */
export function checkNew(first: string, again: string): { first?: string; again?: string } {
  const missing = MIN_PASSPHRASE - [...first].length;
  if (missing > 0) return { first: `Use at least ${MIN_PASSPHRASE} characters: ${missing} more.` };
  if (first !== again) return { again: 'The two do not match.' };
  return {};
}

export const NEW_HINT = `At least ${MIN_PASSPHRASE} characters. Four unrelated words are easy to remember and hard to guess.`;

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Tells password managers whether to fill in or to suggest and store. */
  use: 'current-password' | 'new-password';
  hint?: string;
  error?: string | undefined;
  first?: boolean;
  shown: boolean;
}

export function PassphraseField({ id, label, value, onChange, use, hint, error, first = false, shown }: FieldProps) {
  const input = useRef<TextFieldRef>(null);
  useEffect(() => {
    if (!first) return;
    // After the sheet has opened, which takes the focus itself. Someone already typing keeps the cursor.
    const timer = setTimeout(() => {
      if (!(document.activeElement instanceof HTMLInputElement)) input.current?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, [first]);
  // Back to what has to be typed again.
  useEffect(() => void (error && input.current?.focus()), [error]);
  return (
    <TextField
      ref={input}
      id={id}
      label={label}
      value={value}
      onChangeText={onChange}
      secureTextEntry={!shown}
      autoComplete={use}
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      enterKeyHint="go"
      submitBehavior="submit"
      {...(hint && { hint })}
      {...(error && { error })}
    />
  );
}

export const ShowPassphrase = ({ shown, onChange }: { shown: boolean; onChange: (shown: boolean) => void }) => (
  <Chip title="Show" label="Show the passphrase" icons={['eye-closed', 'eye-open']} selected={shown} onChange={onChange} />
);

/** Whether to offer Face ID, Touch ID or a fingerprint in this browser. `undefined` until that is known. */
export function usePasskeyOffer(): boolean | undefined {
  const [offered, setOffered] = useState<boolean>();
  useEffect(() => void passkeysCanUnlock().then(setOffered), []);
  return offered;
}

interface FormProps {
  submit: string;
  busy: boolean;
  onSubmit: () => void;
  children: ReactNode;
}

/** A real form, so that password managers recognise it. Nothing is ever sent. */
export function PassphraseForm({ submit, busy, onSubmit, children }: FormProps) {
  const form = useRef<HTMLFormElement>(null);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit();
  };
  return (
    <form
      ref={form}
      onSubmit={send}
      // Before the field sees the key, which it does not pass on.
      onKeyDownCapture={(event) => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') form.current?.requestSubmit();
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: space.m }}
    >
      <input type="text" name="username" autoComplete="username" value="Rx Builder saved patients" readOnly hidden />
      {children}
      <Button title={busy ? 'One moment…' : submit} kind="primary" size="large" disabled={busy} onPress={() => form.current?.requestSubmit()} />
    </form>
  );
}
