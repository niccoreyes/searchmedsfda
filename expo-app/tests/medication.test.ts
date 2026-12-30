import type { Bundle, Medication, MedicationRequest, ServiceRequest } from 'fhir/r4';

import { fromRequestedTest, medicineOf, PRINTED } from '../src/fhir/map';
import { asMedication } from '../src/fhir/medication';
import { blankPrescription, type Prescription, type PrescriptionItem } from '../src/prescription';
import { chartPrescriptions, loadedForm, unchangedLines } from '../src/smart/chart';
import { orderBundle, ordersFor } from '../src/smart/orders';
import { sameOrder } from '../src/smart/same';

// Made-up data only.
const PATIENT = 'patient-1';
const key = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const line = (n: number, parts: Partial<PrescriptionItem>): PrescriptionItem => ({ key: key(n), reg: '', generic: '', brand: '', strength: '', form: '', quantity: '10', sig: 'once a day', ...parts });
const ITEMS = {
  generic: line(1, { generic: 'Paracetamol', strength: '500 mg', form: 'Tablet' }),
  both: line(2, { reg: 'DR-TEST-1', generic: 'Paracetamol (as sample salt)', brand: 'Samplex', strength: '250 mg/5 mL', form: 'Syrup' }),
  brandOnly: line(3, { brand: 'Samplex', strength: '500 mg', form: 'Capsule' }),
  combination: line(4, { generic: 'Sitagliptin + Metformin', brand: 'Twosample', strength: '50 mg/500 mg', form: 'Film-Coated Tablet' }),
  unreadable: line(5, { generic: 'Sample cream', strength: '1% w/w', form: 'Cream' }),
  slashes: line(6, { generic: 'Alpha/Beta', strength: '5 mg/ 1g per dose' }),
  none: line(7, { generic: 'Cetirizine', brand: 'None', strength: '10 mg', form: 'Tablet' }),
  nameOnly: line(8, { generic: 'Compounded mouthwash' }),
};
const form = (items: PrescriptionItem[]): Prescription => ({ ...blankPrescription(() => 'group'), patientId: PATIENT, patientName: 'Juan Sample', doctorName: 'Dr Sample', date: '2026-12-31', items });
const orderOf = (item: PrescriptionItem) => ordersFor(form([item]), PATIENT)[0]!.resource as MedicationRequest;
const medicationOf = (request: MedicationRequest) => request.contained!.find((one): one is Medication => one.resourceType === 'Medication')!;

describe('a medicine as a FHIR Medication', () => {
  it.each(Object.entries(ITEMS))('reads back the same and equals the older shape: %s', (_, item) => {
    const older = orderOf(item);
    const newer = asMedication(older);
    expect(newer.medicationCodeableConcept).toBeUndefined();
    expect(newer.medicationReference?.reference).toBe('#medication');
    expect(JSON.stringify(newer)).not.toContain('rxbuilder.vercel.app/fhir/StructureDefinition');
    const { brand, ...expected } = medicineOf(older);
    expect(medicineOf(newer)).toEqual({ ...expected, brand: brand === 'None' ? '' : brand });
    expect(sameOrder(older, newer)).toBe(true);
    expect(sameOrder(newer, older)).toBe(true);
    expect(sameOrder(newer, asMedication(orderOf({ ...item, strength: '999 mg' })))).toBe(false);
  });

  it('gives numbers only where the strength reads in one way, and keeps the words', () => {
    const strength = (item: PrescriptionItem) => medicationOf(asMedication(orderOf(item))).ingredient!.map((one) => [one.itemCodeableConcept?.text, one.strength?.numerator?.value, one.strength?.denominator?.value, one.strength?.extension?.[0]?.valueString]);
    expect(strength(ITEMS.generic)).toEqual([['Paracetamol', 500, 1, '500 mg']]);
    expect(strength(ITEMS.both)).toEqual([['Paracetamol (as sample salt)', 250, 5, '250 mg/5 mL']]);
    expect(strength(ITEMS.brandOnly)).toEqual([[undefined, 500, 1, '500 mg']]);
    expect(strength(ITEMS.combination)).toEqual([['Sitagliptin', 50, 1, '50 mg'], ['Metformin', 500, 1, '500 mg']]);
    expect(strength(ITEMS.unreadable)).toEqual([['Sample cream', undefined, undefined, '1% w/w']]);
  });

  it('goes only to a record that says it takes it', () => {
    const rx = { ...form([ITEMS.both]), tests: [{ key: key(9), test: '', name: 'Sample test', codes: [], preparation: 'Fast', optional: true }], printPreparation: true };
    const orders = ordersFor(rx, PATIENT);
    expect(orderBundle(orders).entry!.map(({ resource }) => resource)).toEqual(orders.map(({ resource }) => resource));
    const sent = JSON.stringify(orderBundle(orders, new Set(['MedicationRequest', 'ServiceRequest'])));
    expect(sent).toContain('"medicationReference"');
    expect(sent).not.toContain(PRINTED);
    expect(sent).toContain('Optional test');
    expect(sent).not.toContain('rxbuilder.vercel.app/fhir/StructureDefinition');
    const test = orders[1]!.resource;
    expect(sameOrder(test, asMedication(test))).toBe(true);
    expect(fromRequestedTest(asMedication(test) as ServiceRequest)).toMatchObject({ optional: true, preparation: 'Fast' });
    const loaded = chartPrescriptions([{ resourceType: 'Bundle', type: 'searchset', entry: [{ resource: { ...asMedication(test), status: 'active' } as ServiceRequest }] }], PATIENT);
    expect(loaded[0]).toMatchObject({ testNotes: '', tests: [{ optional: true }] });
  });

  it('loads from a chart as it was, replaced and cancelled orders included', () => {
    const entry = (item: PrescriptionItem, status: MedicationRequest['status']) => ({ resource: { ...asMedication(orderOf(item)), id: item.key, status } });
    const answer: Bundle = { resourceType: 'Bundle', type: 'searchset', entry: [entry(ITEMS.both, 'active'), entry(ITEMS.brandOnly, 'cancelled'), entry(ITEMS.combination, 'stopped')] };
    const found = chartPrescriptions([answer], PATIENT);
    expect(found.flatMap(({ items }) => items)).toEqual([{ ...medicineOf(orderOf(ITEMS.both)), key: ITEMS.both.key }]);
    const rx = loadedForm({ ...blankPrescription(() => 'group'), patientId: PATIENT }, found, '2026-12-31');
    expect(unchangedLines(rx)).toEqual(new Set([ITEMS.both.key]));
  });
});
