import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { passkeysCanUnlock } from '../../store/keys';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { TextField, type TextFieldRef } from '../../ui/TextField';
import { space } from '../../ui/tokens';

export { checkNew, NEW_HINT } from './newPassphrase';

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Tells the password manager of the phone whether to fill in or to suggest and store. */
  use: 'current-password' | 'new-password';
  hint?: string;
  error?: string | undefined;
  first?: boolean;
  shown: boolean;
}

const Submit = createContext(() => {});

export function PassphraseField({ id, label, value, onChange, use, hint, error, first = false, shown }: FieldProps) {
  const input = useRef<TextFieldRef>(null);
  const submit = useContext(Submit);
  useEffect(() => {
    if (!first) return;
    // The keyboard does not come up while the sheet is still opening.
    const timer = setTimeout(() => input.current?.focus(), 500);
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
      onSubmitEditing={submit}
      {...(hint && { hint })}
      {...(error && { error })}
    />
  );
}

export const ShowPassphrase = ({ shown, onChange }: { shown: boolean; onChange: (shown: boolean) => void }) => (
  <Chip title="Show" label="Show the passphrase" icons={['eye-closed', 'eye-open']} selected={shown} onChange={onChange} />
);

/** Whether this phone can recognise a face or fingerprint. `undefined` until that is known. */
export function usePasskeyOffer(): boolean | undefined {
  const [offered, setOffered] = useState<boolean>();
  useEffect(() => void passkeysCanUnlock().then(setOffered), []);
  return offered;
}

export function PassphraseForm({ submit, busy, onSubmit, children }: { submit: string; busy: boolean; onSubmit: () => void; children: ReactNode }) {
  const send = () => !busy && onSubmit();
  return (
    <Submit.Provider value={send}>
      <View style={{ gap: space.m }}>
        {children}
        <Button title={busy ? 'One moment…' : submit} kind="primary" size="large" disabled={busy} onPress={send} />
      </View>
    </Submit.Provider>
  );
}
