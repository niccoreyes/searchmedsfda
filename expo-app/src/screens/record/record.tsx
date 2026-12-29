import { lazy, Suspense, useEffect, useState } from 'react';
import { View } from 'react-native';

import { draftTrouble, form, useForm } from '../../form';
import { missingForSave } from '../../gaps';
import type { PageKind } from '../../prescription';
import { connect, connection, disconnect, isForPatient, lastServer, putOnForm, recordSheet, takeDetails, type Connection } from '../../smart/connection';
import { canList } from '../../smart/client';
import { isOfAnotherChart } from '../../smart/guard';
import { DEMO, DEMO_WARNING, isDemo, USUAL_CLIENT_ID } from '../../smart/address';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Card';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { leadTo } from '../rx/lead';

const ConnectSheet = lazy(() => import('./ConnectSheet').then((m) => ({ default: m.ConnectSheet })));
const PatientSheet = lazy(() => import('./PatientSheet').then((m) => ({ default: m.PatientSheet })));
const LoadSheet = lazy(() => import('./LoadSheet').then((m) => ({ default: m.LoadSheet })));
const SendSheet = lazy(() => import('./SendSheet').then((m) => ({ default: m.SendSheet })));

/** The sheets about the health record, over whichever screen is open. */
export function RecordHost() {
  const sheet = recordSheet.use((value) => value);
  const record = connection.use((value) => value);
  return (
    <Suspense fallback={null}>
      {sheet?.kind === 'connect' && <ConnectSheet request={sheet} />}
      {sheet?.kind === 'patient' && record && <PatientSheet record={record} />}
      {sheet?.kind === 'load' && record && <LoadSheet record={record} />}
      {sheet?.kind === 'send' && <SendSheet {...sheet} />}
    </Suspense>
  );
}

const DisconnectButton = () => <Button size="small" title="Disconnect" label="Disconnect from the health record" onPress={disconnect} />;

/** Asked once for each connection. */
const listing = new WeakMap<object, Promise<boolean>>();
function useLists(record: Connection | undefined) {
  const [lists, setLists] = useState(false);
  useEffect(() => {
    setLists(false);
    if (!record || isDemo(record)) return;
    let gone = false;
    const asked = listing.get(record) ?? canList(record);
    listing.set(record, asked);
    asked.then(
      (can) => !gone && setLists(can),
      () => listing.delete(record),
    );
    return () => {
      gone = true;
    };
  }, [record]);
  return lists;
}

/** At the top of both forms while connected. */
export function RecordBar() {
  const record = connection.use((value) => value);
  const matches = useForm((rx) => isForPatient(rx, record));
  const other = useForm((rx) => record !== undefined && isOfAnotherChart(rx, record));
  const lists = useLists(record);
  if (!record) return null;
  const { patientName } = record.patient;
  if (isDemo(record)) {
    return (
      <Banner
        tone="warning"
        text={`Demo, with the made-up patient ${patientName}. ${DEMO_WARNING} Your own form is set aside and comes back when you leave.`}
        action={
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {!matches && <Button size="small" title="Use the demo patient" onPress={() => putOnForm(record, false)} />}
            <Button size="small" title="Leave the demo" onPress={disconnect} />
          </View>
        }
      />
    );
  }
  return (
    <Banner
      tone={matches ? 'success' : 'warning'}
      text={matches ? `Connected to ${record.name}, for ${patientName}.` : other ? `Connected to ${record.name}, where ${patientName} is open. This form belongs to another chart.` : `Connected to ${record.name}. This form is not for ${patientName}, who is open there.`}
      action={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {!matches && <Button size="small" title="Use this patient" label={`Use this patient, ${patientName}`} onPress={() => recordSheet.set({ kind: 'patient' })} />}
          {lists && <Button size="small" title="Load current orders" onPress={() => recordSheet.set({ kind: 'load' })} />}
          <DisconnectButton />
        </View>
      }
    />
  );
}

/** Beside Save while connected. It only opens the question. */
export function SendButton({ kind }: { kind: PageKind }) {
  const record = connection.use((value) => value);
  if (!record) return null;
  const ask = () => {
    const rx = form.get();
    const refuse = (why: string) => showSnackbar({ text: why, tone: 'danger' });
    if (draftTrouble.get() === 'other tab') return refuse('First choose which version of the form to keep, at the top.');
    const missing = missingForSave(rx, kind);
    if (missing?.on === kind) return leadTo(missing.field, missing.save?.replace(/\bsave$/, 'send'));
    if (missing) return refuse(`Not sent. A ${missing.on === 'rx' ? 'medicine' : 'lab test'} has no name yet.`);
    if (isDemo(record) && !isForPatient(rx, record)) return refuse('Not sent. The demo only sends for its made-up patient, exactly as given. Choose “Use the demo patient” at the top first.');
    if (isOfAnotherChart(rx, record)) return refuse(`Not sent. This form belongs to another chart than the one open in ${record.name}. Choose “Use this patient” at the top to start a new form.`);
    if (!isForPatient(rx, record)) return refuse(`Not sent. This form is not for ${record.patient.patientName}, the patient open in ${record.name}. Choose “Use this patient” at the top first.`);
    takeDetails(record);
    recordSheet.set({ kind: 'send', record, rx: form.get() });
  };
  return <Button title="Send to the record" size="large" icon="upload" onPress={ask} style={GROW} />;
}
const GROW = { flexGrow: 1, flexBasis: 200, maxWidth: 360 };

/** In About. */
export function RecordSection({ untitled = false }: { untitled?: boolean }) {
  const record = connection.use((value) => value);
  const open = () => recordSheet.set({ kind: 'connect', iss: '', clientId: USUAL_CLIENT_ID, ...lastServer() });
  return (
    <Section title={untitled ? undefined : 'Health record'}>
      <Text>
        Optional. If your clinic’s record system supports SMART on FHIR, Rx Builder can take the patient from it and send your prescription and lab
        requests back.
      </Text>
      {record ? (
        <>
          <Text>{isDemo(record) ? 'The demo is open.' : `Connected to ${record.name}.`}</Text>
          {isDemo(record) ? <Button title="Leave the demo" onPress={disconnect} /> : <DisconnectButton />}
        </>
      ) : (
        <>
          <Button title="Connect to a health record" onPress={open} />
          <Text>
            To see how it works, try a demo record with a made-up patient. It is on the public SMART App Launcher, a test server that is not ours
            and can be down. Pick a patient there and approve. The demo has a form of its own: your form
            and your saved patients stay out of it. {DEMO_WARNING}
          </Text>
          <Button title="Try with a demo record" onPress={() => void connect(DEMO)} />
        </>
      )}
    </Section>
  );
}
