import { useState } from 'react';
import { View } from 'react-native';

import { form } from '../../form';
import { connection, connectionEnded, recordSheet, sent, type Connection, type RecordSheet } from '../../smart/connection';
import { matches } from '../../smart/clinician';
import { RecordError, sendOrders } from '../../smart/client';
import { DEMO_WARNING, isDemo } from '../../smart/address';
import { contentsOfAll, contentsOfOrder } from '../../smart/contents';
import { ordersFor, refusedKinds, type Order, type Outcome } from '../../smart/orders';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { PatientFacts } from './PatientSheet';

const idOf = ({ iss, patientId }: Connection, order: Order) => `${iss} ${patientId} ${order.key}`;
const contentOf = ({ resource: { meta, ...resource } }: Order) => JSON.stringify(resource);

type Shown = Outcome | { state: 'before'; changed: boolean } | { state: 'closed' };

/** The one question before anything is written into the record, and then what became of each order. */
export function SendSheet({ record, rx }: Extract<RecordSheet, { kind: 'send' }>) {
  const user = record.clinician;
  const [confirmed, confirm] = useState(false);
  const missing = !user && !rx.doctorName.trim();
  const review = !isDemo(record) && !matches(user, rx) && !confirmed;
  const [orders] = useState(() => ordersFor(rx, record.patientId, record.encounterId, user?.reference, record.offers));
  const [outcomes, setOutcomes] = useState<Map<string, Shown>>(() => {
    const closed = refusedKinds(record.scope, orders);
    const known = new Map<string, Shown>();
    for (const order of orders) {
      const before = sent.get(idOf(record, order));
      if (before !== undefined) known.set(order.key, { state: 'before', changed: before !== contentOf(order) });
      else if (closed.includes(order.type)) known.set(order.key, { state: 'closed' });
    }
    return known;
  });
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [over, setOver] = useState(false);

  const open = orders.filter(({ key }) => {
    const state = outcomes.get(key)?.state;
    return state === undefined || state === 'unknown' || state === 'refused';
  });
  const close = () => !busy && recordSheet.set(undefined);

  const still = () => connection.get() === record;
  const send = async () => {
    setBusy(true);
    try {
      const answers = await sendOrders(record, rx, open, still, confirmed);
      const next = new Map<string, Shown>(outcomes);
      open.forEach((order, at) => {
        const outcome = answers[at]!;
        next.set(order.key, outcome);
        if (outcome.state === 'sent' && still()) sent.set(idOf(record, order), contentOf(order));
      });
      setOutcomes(next);
      const there = (key: string) => {
        const outcome = next.get(key);
        return outcome?.state === 'sent' || outcome?.state === 'there' || (outcome?.state === 'before' && !outcome.changed);
      };
      if (orders.every(({ key }) => there(key))) form.finish(rx, { filed: true });
    } catch (error) {
      if (error instanceof RecordError && error.kind === 'ended') {
        setOver(true);
        connectionEnded(record);
      }
      // The sheet says that itself.
      const reason = error instanceof Error ? error.message.replace(/^Not sent\. /, '') : '';
      setOutcomes(new Map([...outcomes, ...open.map(({ key }) => [key, { state: 'refused', reason }] as const)]));
    } finally {
      setTried(true);
      setBusy(false);
    }
  };

  const demo = isDemo(record);
  const unit = orders.every(({ type, identifier }) => type !== 'DocumentReference' && identifier.system === orders[0]!.identifier.system) ? 'order' : 'item';
  const count = (n: number) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  const all = orders.map(({ key }) => outcomes.get(key));
  const uncertain = all.some((outcome) => outcome?.state === 'unknown');
  const done = all.every((outcome) => outcome && (outcome.state === 'sent' || outcome.state === 'there' || (outcome.state === 'before' && !outcome.changed)));
  const summary = !tried
    ? undefined
    : done
      ? { tone: 'success' as const, text: `All of it is in ${record.name}.` }
      : {
          tone: 'danger' as const,
          text: over
            ? `The connection to ${record.name} has ended. Connect again to send the rest.`
            : uncertain
              ? `Not everything was confirmed. Try again: what ${record.name} already has is not written twice.`
              : 'Not everything was sent.',
        };
  return (
    <Sheet
      visible
      title={!tried ? 'Send to the record?' : done ? 'Sent to the record' : 'Not all of it was sent'}
      icon="upload"
      onClose={close}
      footer={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button size="large" title={tried || !open.length ? 'Done' : 'Cancel'} disabled={busy} onPress={close} style={GROW} />
          {open.length > 0 && !over && (
            <Button size="large" kind="primary" title={busy ? 'Sending…' : tried ? `Try ${count(open.length)} again` : `Send ${count(open.length)}`} disabled={busy || review} onPress={send} style={GROW} />
          )}
        </View>
      }
    >
      {summary && <Banner {...summary} />}
      {demo && !tried && <Banner tone="warning" text={DEMO_WARNING} />}
      <View>
        <Text variant="strong">To {record.name}</Text>
        <Text variant="small" tone="inkMuted" selectable>
          {record.iss}
        </Text>
      </View>
      <PatientFacts patient={record.patient} />
      {!demo && !over && (
        <View style={{ gap: space.s }}>
          <Text variant="strong">{user ? 'Signed-in requester' : 'Local prescriber · unverified by the record'}</Text>
          {user && <Text>{user.name || 'Name unavailable'}{user.clinic !== undefined && ` · ${user.clinic || 'Clinic unavailable'}`} · {user.reference}{user.licence && ' · PRC ' + user.licence}</Text>}
          <Text>On this form: {rx.doctorName || 'No prescriber'} · {rx.clinicName || 'No clinic'}{rx.doctorLicence && ' · PRC ' + rx.doctorLicence}</Text>
          {user && <Text variant="small">Only the record reference will be sent for the requester. Your profile stays unchanged.</Text>}
          {missing ? <Banner tone="warning" text="Cancel and add your prescriber name on the form first." /> : review ? (
            <>
              <Banner tone="warning" text={user ? 'Details differ or are incomplete. Check the signed-in requester before sending.' : 'Check that these local details are yours before sending.'} />
              <Button title={user ? 'Use signed-in requester' : 'Confirm local prescriber'} onPress={() => confirm(true)} />
            </>
          ) : null}
        </View>
      )}
      <View role="list" style={{ gap: space.s }}>
        {orders.map((order) => {
          const { key, title, about } = order;
          return (
          <View role="listitem" key={key}>
            <Text>{about ? `${about}: ${title}` : title}</Text>
            {!tried &&
              contentsOfOrder(order).map((line) => (
                <Text key={line} variant="small" tone="inkMuted">
                  {line}
                </Text>
              ))}
            <Result outcome={outcomes.get(key)} name={record.name} />
          </View>
          );
        })}
      </View>
      {!tried && (
        <View>
          {contentsOfAll(orders).map((line) => (
            <Text key={line} variant="small">
              {line}
            </Text>
          ))}
          <Text variant="small" tone="inkMuted">
            {unit === 'item' ? 'The orders are written as active, the notes as documents.' : 'They are written as active orders.'} {demo ? 'Your notes, your name and your signature are not sent.' : 'Your drawn signature is not sent.'} Rx Builder cannot change or take them back afterwards.
          </Text>
        </View>
      )}
    </Sheet>
  );
}
const GROW = { flexGrow: 1, flexBasis: 130 };

function Result({ outcome, name }: { outcome: Shown | undefined; name: string }) {
  if (!outcome) return null;
  const [tone, text] = {
    sent: ['success', 'Sent.'],
    there: ['success', `Already in ${name}, not written again.`],
    changed: ['danger', `Not sent. ${name} still has an earlier version of this order: change it there.`],
    before: outcome.state === 'before' && outcome.changed ? ['warning', `Sent before, and changed here since. ${name} still has the earlier version: change it there.`] : ['success', 'Sent before.'],
    closed: ['danger', `Cannot be sent: ${name} did not give permission for this kind of order.`],
    refused: ['danger', `Not sent. ${outcome.state === 'refused' ? outcome.reason : ''}`],
    unknown: ['danger', `Not confirmed. ${outcome.state === 'unknown' ? outcome.reason : ''}`],
  }[outcome.state] as ['success' | 'warning' | 'danger', string];
  return (
    <Text variant="small" tone={tone}>
      {text}
    </Text>
  );
}
