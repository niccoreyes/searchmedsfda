import { View } from 'react-native';

import { form } from '../../form';
import { isDone, type Prescription } from '../../prescription';
import { contentsOf } from '../../save';
import { isAtAnotherClinic } from '../../smart/clinician';
import { isForPatient, putOnForm, recordSheet, type Connection } from '../../smart/connection';
import { isOfAnotherChart } from '../../smart/guard';
import { isApproximate, sameName, type RecordPatient } from '../../smart/patient';
import { setAside } from '../../store/keeping';
import { fateOf } from '../../store/patientPart';
import { vaultState } from '../../store/vault';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

export function PatientFacts({ patient }: { patient: RecordPatient }) {
  const { patientName, patientAge, patientSex, patientAddress, birthDate } = patient;
  const about = patientAge !== '' && isApproximate(birthDate);
  const facts = [patientSex === 'female' ? 'Female' : patientSex === 'male' ? 'Male' : 'Sex not recorded', patientAge && !about && `Age ${patientAge}`, birthDate ? `Born ${birthDate}${about ? `, about ${patientAge}` : ''}` : 'Birth date not recorded'];
  return (
    <View>
      <Text variant="strong" selectable>
        {patientName || 'No name recorded'}
      </Text>
      <Text variant="small" tone="inkMuted" selectable>
        {facts.filter(Boolean).join(' · ')}
      </Text>
      <Text variant="small" tone="inkMuted" selectable>
        {patientAddress || 'Address not recorded'}
      </Text>
    </View>
  );
}

/** Shows who is open in the record, and touches the form only after a tap. */
export function PatientSheet({ record }: { record: Connection }) {
  const { patient, name } = record;
  const rx = form.get();
  const contents = contentsOf(rx);
  const written = Boolean(contents || rx.notes.trim() || rx.testNotes.trim());
  const unnamed = !rx.patientName.trim() && !rx.patientAge.trim() && !rx.patientSex && !rx.patientAddress.trim();
  const was = rx.patientId === record.localId;
  const other = isOfAnotherChart(rx, record);
  const same = was || sameName(rx.patientName, patient.patientName);
  // A finished form, or one that only names a patient, has done its work and gives way without a question.
  const over = isDone(rx) || fateOf(rx) === 'drop';
  const kept = vaultState.use((state) => state !== 'none');
  const empty = over || (unnamed && !written);
  const mayMove = !over && !other && (unnamed || same);
  const rest = contents || (written ? 'notes' : 'nothing else');
  const about = kept && !mayMove
    ? `The form for ${rx.patientName.trim() || 'someone else'} is not finished.${other && sameName(rx.patientName, patient.patientName) ? ' It belongs to another chart of that name.' : ''} A new form keeps it under Saved.`
    : other
    ? `The form belongs to another chart${rx.patientName.trim() && `, of ${rx.patientName.trim()}`}, with ${rest}. It stays with that chart, even if the names are the same. A new form replaces it. To keep it, save it first.`
    : unnamed
    ? `The form has ${rest} and no patient yet.`
    : isForPatient(rx, record) && isAtAnotherClinic(record.clinician, rx)
      ? `The form is already for this patient, with ${rest}. Its clinic is ${rx.clinicName.trim()}, and in the record you now chose ${record.clinician!.clinic}.`
    : was
      ? `The form was for this patient, with ${rest}, but the name on it was changed.`
    : same
      ? `The form is already for a patient of this name, with ${rest}. Two people can have the same name.`
      : `The form is for ${rx.patientName.trim() || 'someone else'}, with ${rest}. A new form replaces it. To keep it, save it first.`;
  const replace = (earlier: Prescription) => {
    putOnForm(record, true);
    setAside(earlier).catch(() => {});
  };
  return (
    <Sheet
      visible
      title="Patient in the record"
      icon="person"
      onClose={() => recordSheet.set(undefined)}
      footer={
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {(!empty || other || over) && <Button size="large" title="Start a new form" kind={mayMove ? 'secondary' : 'primary'} disabled={!patient.patientName} onPress={() => replace(rx)} style={GROW} />}
          {mayMove && <Button size="large" title="Put on this form" kind="primary" disabled={!patient.patientName} onPress={() => putOnForm(record, false)} style={GROW} />}
        </View>
      }
    >
      <Text variant="small">Open in {name}:</Text>
      <PatientFacts patient={patient} />
      {!patient.patientName && <Banner tone="warning" text="Without a name, this patient cannot be put on the form." />}
      {patient.deceased && <Banner tone="warning" text="The record says this patient has died." />}
      {!empty && <Banner tone="warning" text={about} />}
    </Sheet>
  );
}
const GROW = { flexGrow: 1, flexBasis: 150 };
