import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { today } from '../../dates';
import { form } from '../../form';
import { hasPatient, isDone, medicineName, testLine } from '../../prescription';
import { isDemo } from '../../smart/address';
import { chartOrders, loadedForm, type ChartPrescription } from '../../smart/chart';
import { canBeRemoved, listOrders, RecordError, removeOrder, type Listing, type RemovableOrder } from '../../smart/client';
import { saysItReplaces } from '../../smart/orders';
import { connection, connectionEnded, lasting, patientOf, recordSheet, takeDetails, type Connection } from '../../smart/connection';
import { isForPatient, sent } from '../../smart/held';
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

const lineText = (key: string, { items, tests, own }: ChartPrescription) => {
  const item = items.find((one) => one.key === key);
  if (item) return [medicineName(item), item.sig].filter(Boolean).join(': ');
  const test = tests.find((one) => one.key === key);
  return test ? `${own ? 'Test' : 'Request'}: ${testLine(test)}` : '';
};

/** The question about one order, before anything is changed in the record. */
interface Asking {
  key: string;
  order: RemovableOrder;
  text: string;
  date: string;
  /** Why it is asked again. */
  again?: 'changed' | 'unknown';
}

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
  const [asking, setAsking] = useState<Asking>();
  const [busy, setBusy] = useState(false);
  /** What became of the last removal. */
  const [said, setSaid] = useState<{ tone: 'success' | 'warning' | 'danger'; text: string }>();
  /** Counted up to read the list again. */
  const [reading, setReading] = useState(0);
  const removing = useRef(false);
  const close = () => {
    // The answer to a removal is waited for, so that it is not lost.
    if (!removing.current) recordSheet.set(undefined);
  };

  useEffect(() => {
    let gone = false;
    // While it is read again, nothing of the earlier answer can be loaded or removed.
    setFound(undefined);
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
  }, [reading]);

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

  /** The line leaves the form with the order, and is no longer counted as one the record has. */
  const takeOff = (key: string) => {
    const now = form.get();
    if (!isForPatient(now, record)) return;
    const { [key]: _, ...loaded } = now.loaded ?? {};
    const filed = isDone(now);
    form.update({ items: now.items.filter((one) => one.key !== key), tests: now.tests.filter((one) => one.key !== key), ...(now.loaded && { loaded }) });
    if (filed) form.finish(form.get(), { filed: true });
  };

  const remove = async ({ key, order, text, date }: Asking) => {
    if (removing.current || connection.get() !== record) return;
    removing.current = true;
    setBusy(true);
    try {
      const result = await removeOrder(record, order);
      if (connection.get() !== record) return;
      if (result.state === 'removed') {
        sent.delete(`${record.iss} ${record.patientId} ${key}`);
        takeOff(key);
        setFound((all) =>
          all?.flatMap((one) => {
            const left = { ...one, items: one.items.filter((item) => item.key !== key), tests: one.tests.filter((test) => test.key !== key) };
            return left.items.length || left.tests.length ? [left] : [];
          }),
        );
        setSaid({ tone: 'success', text: `Removed from ${name}: ${text}` });
        setAsking(undefined);
      } else if (result.state === 'changed') {
        const [now] = chartOrders([{ resourceType: 'Bundle', type: 'searchset', entry: [{ resource: result.now }] }], record.patientId).prescriptions;
        const [line] = now ? [...now.orders.keys()] : [];
        if (now && line) setAsking({ key, order: result.now, text: lineText(line, now), date, again: 'changed' });
        else {
          setSaid({ tone: 'warning', text: `It changed in ${name}. Look at the list again.` });
          setAsking(undefined);
          setReading((n) => n + 1);
        }
      } else if (result.state === 'unknown') {
        setAsking({ key, order, text, date, again: 'unknown' });
      } else if (result.state === 'outdated') {
        setSaid({ tone: 'warning', text: `${result.reason} This is the list as it is now.` });
        setAsking(undefined);
        setReading((n) => n + 1);
      } else {
        setSaid({ tone: 'danger', text: result.reason });
        setAsking(undefined);
      }
    } catch (error) {
      if (error instanceof RecordError && error.kind === 'ended') {
        connectionEnded(record);
        // A request may have arrived before the connection was found to have ended, also one that the browser sent again by itself.
        lasting(`The connection to ${name} has ended, and the removal was not confirmed. Open the chart again and see whether the order is still there.`);
        return;
      }
      setSaid({ tone: 'danger', text: error instanceof Error ? error.message : `${name} did not answer.` });
      setAsking(undefined);
    } finally {
      removing.current = false;
      setBusy(false);
    }
  };

  if (asking) {
    const here = isForPatient(rx, record) && [...rx.items, ...rx.tests].some(({ key }) => key === asking.key);
    return (
      <Sheet
        visible
        title="Remove from the record?"
        icon="person"
        part="remove"
        onClose={close}
        footer={
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            <Button size="large" title="Keep it" disabled={busy} onPress={() => setAsking(undefined)} style={GROW} />
            <Button size="large" kind="erase" title={busy ? 'Removing…' : asking.again === 'unknown' ? 'Try again' : 'Remove from the record'} disabled={busy} onPress={() => void remove(asking)} style={GROW} />
          </View>
        }
      >
        {asking.again === 'changed' && <Banner tone="warning" text={`It changed in ${name} after it was read. Nothing was removed. This is what it says now.`} />}
        {asking.again === 'unknown' && <Banner tone="warning" text={`${name} did not answer clearly, so it is not known whether it was removed. Trying again is safe.`} />}
        <Text variant="small">
          {name}, for {patient.patientName}. Order of {asking.date || 'no date'}.
        </Text>
        <Text>{asking.text}</Text>
        <Text variant="small">
          This {asking.order.resourceType === 'MedicationRequest' ? 'cancels' : 'revokes'} the order in {name}, now. It is not only a change to this form, and it cannot be undone from Rx Builder.
        </Text>
        {here && <Text variant="small">The line is also taken off the form.</Text>}
      </Sheet>
    );
  }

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
      {said && <Banner tone={said.tone} text={said.text} />}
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
      {found?.map((prescription) => {
        const { key: day, date, own, items, tests, orders } = prescription;
        return (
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
          {[...items, ...tests].map(({ key }) => {
            const text = lineText(key, prescription);
            const order = orders.get(key);
            const type = order?.resourceType;
            if (!order || !canBeRemoved(order) || !read.some((one) => one.type === type && one.removable))
              return (
                <Text key={key} variant="small">
                  {text}
                </Text>
              );
            return (
              <View key={key} style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: space.s }}>
                <Text variant="small" style={{ flex: 1 }}>
                  {text}
                </Text>
                <View>
                  <Button size="small" kind="danger" title="Remove" label={`Remove from the record: ${text}`} onPress={() => (setSaid(undefined), setAsking({ key, order, text, date }))} />
                </View>
              </View>
            );
          })}
        </View>
        );
      })}
      {Boolean(found?.length) && (
        <Text variant="small" tone="inkMuted">
          Lines you leave as they are are not sent again. Taking a line off the form does not cancel it in {name}.
          {read.some((one) => one.removable) ? ' To cancel an order there, use Remove beside it.' : ''}
          {replaces ? '' : ` Changes to loaded lines cannot be sent back to ${name} yet.`}
        </Text>
      )}
    </Sheet>
  );
}
const GROW = { flexGrow: 1, flexBasis: 130 };
