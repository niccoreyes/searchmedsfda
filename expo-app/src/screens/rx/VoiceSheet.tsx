import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { form } from '../../form';
import { Banner } from '../../ui/Banner';
import { Button, IconButton } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { confirm } from '../../ui/ConfirmSheet';
import { FieldGroup } from '../../ui/FieldShell';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { space } from '../../ui/tokens';
import { dictation } from '../../voice/microphone';
import type { Microphone } from '../../voice/microphone.types';
import { Transcript } from '../../voice/transcript';
import { nameCheck, setNameCheck, useNameCheck } from '../../voice/nameCheck';
import { snomedHere } from '../../voice/snomedHere';
import { useHeard } from '../../voice/useHeard';
import { HeardRow } from './HeardRow';

const count = (n: number) => `${n} ${n === 1 ? 'medicine' : 'medicines'}`;

/** Keeps listening while medicines are said one after another. Nothing is added before the doctor has seen it. */
export function VoiceSheet({ onClose }: { onClose: () => void }) {
  const [transcript] = useState(() => new Transcript());
  const [said, setSaid] = useState('');
  const [live, setLive] = useState('');
  const [listening, setListening] = useState(false);
  const [online] = useState(snomedHere);
  const [asking, setAsking] = useState(() => (online && nameCheck() === undefined) || (dictation !== undefined && !dictation.agreed()));
  const names = useNameCheck() !== 'no';
  const [typing, setTyping] = useState(!dictation);
  const [typed, setTyped] = useState('');
  const [stopped, setStopped] = useState<string>();
  const microphone = useRef<Microphone>(undefined);
  const { medicines, left, pick, checkOf, trouble } = useHeard(said);
  const ready = medicines.filter((medicine) => !medicine.asks);
  const open = medicines.length - ready.length;

  const show = () => {
    setSaid(transcript.said);
    setLive(transcript.live);
  };
  const listen = () => {
    microphone.current ??= dictation!.create({
      transcript,
      onHeard: show,
      onStop: (trouble) => {
        setListening(false);
        setStopped(trouble);
        if (trouble) setTyping(true);
      },
    });
    setStopped(undefined);
    setTyping(false);
    setListening(true);
    microphone.current.start();
  };
  useEffect(() => {
    if (dictation && !asking) listen();
    return () => microphone.current?.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const read = () => {
    // What is typed starts a new medicine.
    if (typed.trim()) transcript.type(`next ${typed.trim()}`);
    show();
    setTyped('');
  };
  const close = async () => {
    microphone.current?.stop();
    if (medicines.length && !(await confirm({ title: `Discard ${count(medicines.length)}?`, message: 'What you said has not been added to the prescription yet.', confirm: 'Discard' }))) return;
    onClose();
  };
  const add = () => {
    const undo = form.addItems(ready.map(({ generic, brand, reg, strength, form, quantity, sig }) => ({ generic, brand, reg, strength, form, quantity, sig })));
    ready.forEach(({ id }) => pick(id, { removed: true }));
    showSnackbar({ text: `Added ${count(ready.length)}.`, tone: 'success', action: { title: 'Undo', onPress: undo } });
    // The ones with an open question stay here.
    if (!open) onClose();
  };

  const answer = () => {
    if (online) setNameCheck(names ? 'yes' : 'no');
    setAsking(false);
  };
  const check = online && (
    <View style={{ flexDirection: 'row' }}>
      <Chip
        title="Check names online"
        label="Check the names of medicines online, on the server of FHIRLab or, when that is down, of CSIRO in Australia"
        icons={['close', 'check']}
        selected={names}
        onChange={(on) => setNameCheck(on ? 'yes' : 'no')}
      />
    </View>
  );

  const footer = medicines.length > 0 && !asking && (
    <Button kind="primary" size="large" icon="plus" title={ready.length ? `Add ${count(ready.length)}` : 'Answer the question first'} disabled={!ready.length} onPress={add} />
  );
  return (
    <Sheet visible title="Add by voice" icon="mic" onClose={() => void close()} footer={footer}>
      {asking ? (
        <>
          {dictation && <Text tone="inkMuted">{dictation.note}</Text>}
          {online && (
            <Text tone="inkMuted">
              The names of the medicines can also be checked with SNOMED CT on the server of FHIRLab or, when that is down, on the one of CSIRO in
              Australia. Only the names go there, not the doses or directions. Without the check, names are still found in the list inside the app.
            </Text>
          )}
          {check}
          {dictation && (
            <Button
              kind="primary"
              size="large"
              icon="mic"
              title="Use the microphone"
              onPress={() => {
                dictation!.agree();
                answer();
                listen();
              }}
            />
          )}
          <Button
            size="large"
            kind={dictation ? 'secondary' : 'primary'}
            title={dictation ? 'Type instead' : 'Continue'}
            onPress={() => {
              answer();
              setTyping(true);
            }}
          />
        </>
      ) : (
        <>
          {dictation && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <IconButton
                round
                size="call"
                kind={listening ? 'erase' : 'primary'}
                icon={listening ? 'stop' : 'mic'}
                label={listening ? 'Stop listening' : 'Start listening'}
                onPress={() => (listening ? microphone.current?.stop() : listen())}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="strong">{listening ? 'Listening…' : medicines.length ? 'Paused' : 'Tap to speak'}</Text>
                <Text variant="small" tone="inkMuted" numberOfLines={3}>
                  {live || (medicines.length ? (listening ? 'Say the next medicine, or “scratch that” to drop the last one.' : 'Tap the microphone to go on.') : '“Amoxicillin 500 mg capsule, 1 cap three times a day for 7 days, quantity 21. Next, losartan 50 mg…”')}
                </Text>
              </View>
            </View>
          )}
          {stopped && <Banner tone="warning" text={stopped} />}
          {trouble && <Banner tone="danger" text="What you said could not be read. Try again." />}
          {medicines.length > 0 && (
            <View role="list" aria-label="Heard">
              <FieldGroup>
                {medicines.map((medicine) => (
                  <HeardRow key={medicine.id} medicine={medicine} check={checkOf(medicine)} onPick={(choice) => pick(medicine.id, choice)} />
                ))}
              </FieldGroup>
            </View>
          )}
          <Text variant="small" tone="inkMuted" role="status" aria-live="polite" style={!left && !open ? { height: 0, marginTop: -space.m, overflow: 'hidden' } : null}>
            {[open > 0 && `${count(open)} ${open === 1 ? 'needs' : 'need'} an answer.`, left && `Not used: “${left}”.`].filter(Boolean).join(' ')}
          </Text>
          {typing ? (
            <View style={{ gap: space.s }}>
              <TextField
                id="voice-typed"
                label="Type, or use the microphone on your keyboard"
                placeholder="Losartan 50 mg, 1 tablet once a day"
                value={typed}
                onChangeText={setTyped}
                onSubmitEditing={read}
                submitBehavior="submit"
                enterKeyHint="done"
                autoCapitalize="none"
              />
              <Button title="Read it" disabled={!typed.trim()} onPress={read} />
            </View>
          ) : (
            <Button kind="quiet" title="Type instead" onPress={() => setTyping(true)} />
          )}
          {check}
        </>
      )}
    </Sheet>
  );
}
