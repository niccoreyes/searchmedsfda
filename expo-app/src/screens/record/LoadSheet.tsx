import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { today } from '../../dates';
import { form } from '../../form';
import { hasPatient, isDone, medicineName, testLine } from '../../prescription';
import { isDemo } from '../../smart/address';
import { chartOrders, loadedForm, type ChartPrescription } from '../../smart/chart';
import { listOrders, RecordError, type Listing } from '../../smart/client';
import { saysItReplaces } from '../../smart/orders';
import { connection, connectionEnded, patientOf, recordSheet, takeDetails, type Connection } from '../../smart/connection';
import { isForPatient } from '../../smart/held';
import { setAside } from '../../store/keeping';
import * as vault from '../../store/vault';
import { fateOf } from '../../store/patientPart';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Sheet } from '../../ui/Sheet';
import { showSnackbar } from '../../ui/Snackbar';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

/** Which of the record's current orders to put on the form. Nothing is touched until a tap. */
export function LoadSheet({ record }: { record: Connection }) {
  const { name, patient } = record;
  const [found, setFound] = useState<ChartPrescription[]>();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [trouble, setTrouble] = useState('');
  const [more, setMore] = useState(false);
  const [unnamed, setUnnamed] = useState(0);
  const [listings, setListings] = useState<Listing[]>([]);
  /** Whether this device has a place for a form that gives way. */
  const [keeps, setKeeps] = useState(false);
  const close = () => recordSheet.set(undefined);

  useEffect(() => {
    let gone = false;
    vault.refresh().then((state) => !gone && setKeeps(state !== 'none'), () => {});
    listOrders(record).then(
      (asked) => {
        if (gone || connection.get() !== record) return;
        const { prescriptions: all, unnamed } = chartOrders(asked.flatMap((one) => (one.state === 'read' ? one.answers : [])), record.patientId);
        setListings(asked);
        setMore(asked.some((one) => one.state === 'read' && one.more));
        setUnnamed(unnamed);
        setFound(all);
        setChosen(new Set(all.slice(0, 1).map(({ key }) => key)));
      },
      (error) => {
        if (gone) return;
        if (error instanceof RecordError && error.kind === 'ended') connectionEnded(record);
        setTrouble(error instanceof Error ? error.message : `${name} did not answer.`);
      },
    );
    return () => {
      gone = true;
    };
  }, []);

  const demo = isDemo(record);
  // A record that replaces orders says so in its answers.
  const replaces = listings.some((one) => one.state === 'read' && one.answers.some(saysItReplaces));
  const read = listings.filter((one) => one.state === 'read');
  const rx = form.get();
  // Work that exists nowhere else.
  const unsaved = !isDone(rx) && fateOf(rx) !== 'drop' && Boolean(rx.items.length || rx.tests.length || rx.notes.trim() || rx.testNotes.trim() || rx.followUp);
  const picked = found?.filter(({ key }) => chosen.has(key)) ?? [];
  const lines = picked.reduce((n, { items, tests }) => n + items.length + tests.length, 0);
  const load = async () => {
    const earlier = form.get();
    // Kept first: the form is not replaced if that fails.
    if (unsaved && keeps && !demo && hasPatient(earlier)) {
      try {
        await setAside(earlier);
      } catch {
        setTrouble('The work on the form could not be kept, so nothing was loaded.');
        return;
      }
      if (form.get() !== earlier || connection.get() !== record) return;
    }
    if (!isForPatient(earlier, record) || earlier.items.length || earlier.tests.length) form.startFor({ ...earlier, ...patientOf(record) });
    const { notesFrom, followUp, done, loaded, loadedDate, ...empty } = form.get();
    form.replace(loadedForm({ ...empty, ...patientOf(record), items: [], tests: [] }, picked, today()));
    takeDetails(record);
    // The record has it all as it is.
    form.finish(form.get(), { filed: true });
    close();
    showSnackbar({ text: `Loaded ${lines} from ${name}. Change what you need, then send.`, tone: 'success', action: { title: 'Undo', onPress: () => form.replace(earlier) } });
  };

  return (
    <Sheet
      visible
      title="Orders in the record"
      icon="person"
      onClose={close}
      footer={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button size="large" title="Cancel" onPress={close} style={GROW} />
          {Boolean(found?.length) && <Button size="large" kind="primary" title={unsaved ? 'Replace the form and load' : 'Load on the form'} disabled={!lines} onPress={load} style={GROW} />}
        </View>
      }
    >
      <Text variant="small">
        {name}, for {patient.patientName}. Current orders.
      </Text>
      {trouble ? <Banner tone="danger" text={trouble} /> : !found ? <Text>Reading…</Text> : !found.length && read.length === listings.length && !more && !unnamed ? <Text>There are no current orders to load.</Text> : null}
      {listings.map((one) => {
        const kind = one.type === 'MedicationRequest' ? 'Medicines' : 'Lab tests';
        if (one.state === 'refused') return <Banner key={one.type} tone="danger" text={`${kind} could not be read from ${name}. ${one.reason}`} />;
        if (one.state === 'unsupported') return <Banner key={one.type} tone="warning" text={`${kind}: ${name} does not offer a way to list them.`} />;
        if (one.state === 'not-allowed') return <Banner key={one.type} tone="warning" text={`${kind}: ${name} did not give permission to read them.`} />;
        return null;
      })}
      {unnamed > 0 && <Banner tone="warning" text={`${unnamed === 1 ? 'One order is' : `${unnamed} orders are`} named in a way Rx Builder cannot read. See ${name}.`} />}
      {unsaved && Boolean(found?.length) && <Banner tone="warning" text={keeps && !demo && hasPatient(rx) ? 'The form has work that is not saved. Loading moves it to the forms not saved, under Saved.' : 'The form has work that is not saved. Loading replaces it. To keep it, save it first.'} />}
      {more && <Banner tone="warning" text={`${name} has more orders than are shown here.`} />}
      {found?.map(({ key: day, date, own, items, tests }) => (
        <View key={day} style={{ gap: space.xs, alignItems: 'flex-start' }}>
          <Chip
            title={date || 'No date'}
            label={`Orders of ${date || 'no date'}${own ? '' : ', written elsewhere'}`}
            icons={['plus', 'check']}
            selected={chosen.has(day)}
            onChange={(on) => setChosen(new Set([...chosen].filter((one) => one !== day).concat(on ? [day] : [])))}
          />
          {!own && (
            <Text variant="small" tone="inkMuted">
              Not written in Rx Builder. Only names, directions and quantities are taken.
            </Text>
          )}
          {[...items.map((item) => ({ key: item.key, text: [medicineName(item), item.sig].filter(Boolean).join(': ') })), ...tests.map((test) => ({ key: test.key, text: `${own ? 'Test' : 'Request'}: ${testLine(test)}` }))].map(({ key, text }) => (
            <Text key={key} variant="small">
              {text}
            </Text>
          ))}
        </View>
      ))}
      {Boolean(found?.length) && (
        <Text variant="small" tone="inkMuted">
          Lines you leave as they are are not sent again. Removing a line here does not cancel it in {name}.
          {replaces ? '' : ` Changes to loaded lines cannot be sent back to ${name} yet.`}
        </Text>
      )}
    </Sheet>
  );
}
const GROW = { flexGrow: 1, flexBasis: 130 };
