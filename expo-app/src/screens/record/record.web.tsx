import { lazy, Suspense } from 'react';
import { View } from 'react-native';

import { draftTrouble, form, useForm } from '../../form';
import { missingForSave } from '../../save';
import { connection, disconnect, isForPatient, lastServer, recordSheet } from '../../smart/connection.web';
import { USUAL_CLIENT_ID } from '../../smart/address';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

const ConnectSheet = lazy(() => import('./ConnectSheet.web').then((m) => ({ default: m.ConnectSheet })));
const PatientSheet = lazy(() => import('./PatientSheet.web').then((m) => ({ default: m.PatientSheet })));
const SendSheet = lazy(() => import('./SendSheet.web').then((m) => ({ default: m.SendSheet })));

/** The sheets about the health record, over whichever screen is open. */
export function RecordHost() {
  const sheet = recordSheet.use((value) => value);
  const record = connection.use((value) => value);
  return (
    <Suspense fallback={null}>
      {sheet?.kind === 'connect' && <ConnectSheet request={sheet} />}
      {sheet?.kind === 'patient' && record && <PatientSheet record={record} />}
      {sheet?.kind === 'send' && <SendSheet {...sheet} />}
    </Suspense>
  );
}

const DisconnectButton = () => <Button size="small" title="Disconnect" label="Disconnect from the health record" onPress={disconnect} />;

/** At the top of both forms while connected. */
export function RecordBar() {
  const record = connection.use((value) => value);
  const matches = useForm((rx) => isForPatient(rx, record));
  if (!record) return null;
  const { patientName } = record.patient;
  return (
    <Banner
      tone={matches ? 'success' : 'warning'}
      text={matches ? `Connected to ${record.name}, for ${patientName}.` : `Connected to ${record.name}. This form is not for ${patientName}, who is open there.`}
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {!matches && <Button size="small" title="Use this patient" label={`Use this patient, ${patientName}`} onPress={() => recordSheet.set({ kind: 'patient' })} />}
          <DisconnectButton />
        </View>
      }
    />
  );
}

/** Beside Save while connected. It only opens the question. */
export function SendButton() {
  const record = connection.use((value) => value);
  if (!record) return null;
  const ask = () => {
    const rx = form.get();
    const problem =
      draftTrouble.get() === 'other tab'
        ? 'First choose which version of the form to keep, at the top.'
        : (missingForSave(rx)?.replace('before saving', 'before sending') ??
          (isForPatient(rx, record) ? undefined : `Not sent. This form is not for ${record.patient.patientName}, the patient open in ${record.name}. Choose “Use this patient” at the top first.`));
    if (problem) showSnackbar({ text: problem, tone: 'danger' });
    else recordSheet.set({ kind: 'send', record, rx });
  };
  return <Button title="Send to the record" size="large" icon="upload" onPress={ask} style={GROW} />;
}
const GROW = { flexGrow: 1, flexBasis: 200, maxWidth: 360 };

/** In About. */
export function RecordSection() {
  const record = connection.use((value) => value);
  const open = () => recordSheet.set({ kind: 'connect', iss: '', clientId: USUAL_CLIENT_ID, ...lastServer() });
  return (
    <Section title="Health record">
      <Text>
        Optional. If your clinic’s record system supports SMART on FHIR, Rx Builder can take the patient from it and send your prescription and lab
        requests back.
      </Text>
      {record ? (
        <>
          <Text>Connected to {record.name}.</Text>
          <DisconnectButton />
        </>
      ) : (
        <Button title="Connect to a health record" onPress={open} />
      )}
    </Section>
  );
}
