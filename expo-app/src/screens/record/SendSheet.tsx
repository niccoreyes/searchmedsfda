import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { form } from '../../form';
import { accepted, connection, connectionEnded, recordSheet, sent, type Connection, type RecordSheet } from '../../smart/connection';
import { differences, matches } from '../../smart/clinician';
import { removedLines, sentFromForm, unchangedLines } from '../../smart/chart';
import { lookUp, RecordError, sendOrders } from '../../smart/client';
import { DEMO_WARNING, isDemo } from '../../smart/address';
import { contentsOfAll, contentsOfOrder } from '../../smart/contents';
import { canReplace, ordersFor, refusedKinds, type Order, type Outcome } from '../../smart/orders';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { mayUpdate } from '../../smart/scopes';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { PatientFacts } from './PatientSheet';

const idOf = ({ iss, patientId }: Connection, order: Order) => `${iss} ${patientId} ${order.key}`;
const contentOf = ({ resource: { meta, ...resource } }: Order) => JSON.stringify(resource);

/** `gone`: sent on this connection, and the record that replaces orders no longer has it, such as after a cancellation. */
type Shown = Outcome | { state: 'before'; changed: boolean } | { state: 'gone' } | { state: 'closed' }
  /** Loaded from the record and left as it was, so it is not sent. `dropped`: the record no longer has it. */
  | { state: 'loaded' } | { state: 'dropped' };

const isThere = (outcome: Shown | undefined) => outcome?.state === 'sent' || outcome?.state === 'there' || outcome?.state === 'loaded' || (outcome?.state === 'before' && !outcome.changed);
const isReplacing = (outcome: Shown | undefined) => outcome?.state === 'changed' && Boolean(outcome.replaces);

/** The one question before anything is written into the record, and then what became of each order. */
export function SendSheet({ record, rx }: Extract<RecordSheet, { kind: 'send' }>) {
  const user = record.clinician;
  const seen = `${record.token} ${rx.doctorName} ${rx.doctorLicence} ${rx.clinicName}`;
  const [confirmed, setConfirmed] = useState(() => Boolean(user) && accepted.has(seen));
  const confirm = () => {
    if (user) accepted.add(seen);
    setConfirmed(true);
  };
  const missing = !user && !rx.doctorName.trim();
  const review = !isDemo(record) && !matches(user, rx) && !confirmed;
  const [orders] = useState(() => ordersFor(rx, record.patientId, record.encounterId, user?.reference, record.offers));
  const [outcomes, setOutcomes] = useState<Map<string, Shown>>(() => {
    const closed = refusedKinds(record.scope, orders);
    const known = new Map<string, Shown>();
    const unchanged = unchangedLines(rx);
    for (const order of orders) {
      const before = sent.get(idOf(record, order));
      // A line that says what was loaded is not sent, also when another version of it was sent before.
      if (unchanged.has(order.key) && before !== contentOf(order)) known.set(order.key, { state: 'loaded' });
      else if (before !== undefined) known.set(order.key, { state: 'before', changed: before !== contentOf(order) });
      else if (closed.includes(order.type)) known.set(order.key, { state: 'closed' });
    }
    return known;
  });
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [over, setOver] = useState(false);
  const [replaces, setReplaces] = useState(false);
  const sending = useRef(false);
  /** Loaded lines are looked for first: one the record no longer has must not count as there. */
  const [checking, setChecking] = useState(() => !isDemo(record) && Boolean(rx.loaded));
  /** The form as this sheet last left it. */
  const latest = useRef(rx);
  /** Notes that the record has these lines as the form now says them. */
  const has = (keys: string[]) => {
    if (form.get() !== latest.current || !still()) return;
    const loaded = sentFromForm(latest.current, keys);
    if (!loaded) return;
    form.update({ loaded });
    latest.current = form.get();
  };
  /** What the clinician chose to replace, also for another try after a lost answer. */
  const chosen = useRef(new Set<string>());
  const replacers = useRef<ReadonlySet<string>>(new Set<string>());
  /** The record could not be asked about something that was sent before. */
  const [unchecked, setUnchecked] = useState(false);
  /** The same, and also while that answer is still awaited: the form is not filed meanwhile. */
  const unsure = useRef(!isDemo(record) && orders.some((order) => sent.has(idOf(record, order))));

  // A record that replaces orders is asked at once, so that the question already says what would be replaced.
  useEffect(() => {
    if (isDemo(record)) return;
    let gone = false;
    const cannotCheck = (unread?: Set<string>) => {
      if (gone) return;
      unsure.current = orders.some(({ key, type }) => outcomes.get(key)?.state === 'before' && (!unread || unread.has(type)));
      setUnchecked(unsure.current);
    };
    lookUp(record, orders).then(({ known, replacing, unread }) => {
      cannotCheck(unread);
      replacers.current = replacing;
      // Once something is being sent, that answer says it all.
      if (gone || sending.current) return;
      setChecking(false);
      const next = new Map<string, Shown>(outcomes);
      for (const order of orders) {
        const before = outcomes.get(order.key);
        const state = known.get(order.key);
        if (before?.state === 'loaded') {
          if (state === undefined && !unread.has(order.type)) next.set(order.key, { state: 'dropped' });
          continue;
        }
        if (before?.state === 'closed' || !canReplace(order) || !replacing.has(order.type)) continue;
        if (state === 'changed') next.set(order.key, { state: 'changed', replaces: true });
        else if (state === 'there') next.set(order.key, { state: 'there' });
        else if (before) next.set(order.key, { state: 'gone' });
      }
      if (replacing.size) setReplaces(true);
      setOutcomes(next);
      has(orders.filter(({ key }) => next.get(key)?.state === 'there').map(({ key }) => key));
      if (!unsure.current && orders.every(({ key }) => isThere(next.get(key)))) form.finish(latest.current, { filed: true });
      // Sending asks again and says what is wrong.
    }, () => {
      cannotCheck();
      if (!gone) setChecking(false);
    });
    return () => {
      gone = true;
    };
  }, []);

  const open = orders.filter(({ key }) => {
    const outcome = outcomes.get(key);
    return outcome === undefined || outcome.state === 'unknown' || outcome.state === 'refused' || outcome.state === 'gone' || isReplacing(outcome);
  });
  const replacements = open.filter(({ key }) => isReplacing(outcomes.get(key)));
  const close = () => !busy && recordSheet.set(undefined);
  const still = () => connection.get() === record;

  const send = async () => {
    sending.current = true;
    for (const { key } of replacements) chosen.current.add(key);
    setBusy(true);
    try {
      const answers = await sendOrders(record, rx, open, still, confirmed, chosen.current, replacers.current);
      const next = new Map<string, Shown>(outcomes);
      open.forEach((order, at) => {
        const outcome = answers[at]!;
        next.set(order.key, outcome);
        if (outcome.state === 'sent' && still()) sent.set(idOf(record, order), contentOf(order));
      });
      setOutcomes(next);
      // What was sent is now what the record has, also for a line that is put back later.
      has(open.filter(({ key }) => ['sent', 'there'].includes(next.get(key)!.state)).map(({ key }) => key));
      if (!unsure.current && orders.every(({ key }) => isThere(next.get(key)))) form.finish(latest.current, { filed: true });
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
  const done = all.every(isThere);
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
            <Button size="large" kind="primary" title={busy ? 'Sending…' : replacements.length ? `${replacements.length < open.length ? 'Send and replace' : 'Replace'} in ${record.name}` : tried ? `Try ${count(open.length)} again` : `Send ${count(open.length)}`} disabled={busy || review || checking} onPress={send} style={GROW} />
          )}
        </View>
      }
    >
      {summary && !(done && unchecked) && <Banner {...summary} />}
      {rx.loaded && rx.date !== rx.loadedDate && all.some((outcome) => outcome?.state === 'loaded') && <Banner tone="warning" text={`The new date is not sent for lines you did not change. ${record.name} keeps their earlier date.`} />}
      {removedLines(rx) > 0 && <Banner tone="warning" text={`Lines you removed here are still in ${record.name}. ${mayUpdate(record.scope, 'MedicationRequest') || mayUpdate(record.scope, 'ServiceRequest') ? 'Where “Load current orders” offers Remove, use that. Otherwise cancel them there.' : 'Cancel them there.'}`} />}
      {unchecked && <Banner tone="warning" text={`${record.name} could not be checked just now. What was sent before is shown as it was then.`} />}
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
              <Banner tone="warning" text={user ? `Not the same as in the record: ${differences(user, rx).join(', ')}. Check the signed-in requester before sending.` : 'Check that these local details are yours before sending.'} />
              <Button title={user ? 'Use signed-in requester' : 'Confirm local prescriber'} onPress={confirm} />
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
            {unit === 'item' ? 'The orders are written as active, the notes as documents.' : 'They are written as active orders.'} {demo ? 'Your notes, your name and your signature are not sent.' : 'Your drawn signature is not sent.'}{' '}
            {replaces ? `Rx Builder cannot take them back afterwards. A medicine or test that you change and send again replaces the earlier one in ${record.name}.` : 'Rx Builder cannot change or take them back afterwards.'}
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
    sent: ['success', outcome.state === 'sent' && outcome.replaced ? `Replaced in ${name}. The earlier version is kept there as cancelled.` : 'Sent.'],
    there: ['success', `Already in ${name}, not written again.`],
    changed: isReplacing(outcome)
      ? ['warning', `Changed: ${name} has an earlier version. Replacing puts this one in its place and keeps the earlier one there as cancelled.`]
      : ['danger', `Not sent. ${name} still has an earlier version of this order: change it there.`],
    gone: ['warning', `Sent before, but no longer active in ${name}. It can be sent again.`],
    before: outcome.state === 'before' && outcome.changed ? ['warning', `Sent before, and changed here since. ${name} still has the earlier version: change it there.`] : ['success', 'Sent before.'],
    loaded: ['success', `As loaded from ${name}. Not sent again.`],
    dropped: ['warning', `No longer active in ${name}, so it is not sent. Change it to send it again.`],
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
