/** Writes public/fhir/: what the app's own FHIR extensions and code lists mean, each at its own address. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'https://rxbuilder.vercel.app/fhir';
const out = join(import.meta.dirname, '../public/fhir');
const common = { version: '1.0.0', status: 'active', experimental: false, date: '2026-12-26', publisher: 'Rx Builder' };

interface Own {
  title: string;
  description: string;
  on: string[];
  /** The type or types of its value, with a fixed `true` for flags. */
  value: string[];
}
const EXTENSIONS: Record<string, Own> = {
  'stated-age': {
    title: 'Age as stated',
    description: 'The age as the prescriber wrote it, such as 34 or "6 months". FHIR R4 has only a birth date, which must not be guessed from an age.',
    on: ['Patient'],
    value: ['Age', 'string'],
  },
  'prescriber-signature': {
    title: 'Signature of the prescriber',
    description: 'The signature as drawn or added by the prescriber, for the printed page. It is an image, not a digital signature that can be verified.',
    on: ['MedicationRequest', 'ServiceRequest'],
    value: ['Signature'],
  },
  'signature-image': {
    title: 'Picture of a signature',
    description: 'In files that hold many requests: where the picture of the signature is, in place of the data of the signature itself. It is the same in many requests and so is written once.',
    on: ['Signature'],
    value: ['Reference'],
  },
  'generic-name': { title: 'Generic name', description: 'The generic name as written by the prescriber.', on: ['CodeableConcept'], value: ['string'] },
  'brand-name': { title: 'Brand name', description: 'The brand name as written by the prescriber.', on: ['CodeableConcept'], value: ['string'] },
  'dosage-strength': { title: 'Strength', description: 'The strength as written by the prescriber, such as 500 mg.', on: ['CodeableConcept'], value: ['string'] },
  'dosage-form': { title: 'Dosage form', description: 'The dosage form as written by the prescriber, such as Capsule.', on: ['CodeableConcept'], value: ['string'] },
  'optional-test': { title: 'Optional test', description: 'True when the prescriber marked this test of a lab request as optional.', on: ['ServiceRequest'], value: ['boolean'] },
  'printed-preparation': { title: 'Preparation printed', description: 'True when the page of the lab request also prints how the patient prepares.', on: ['ServiceRequest', 'RequestGroup'], value: ['boolean'] },
  'follow-up': { title: 'Follow-up day', description: 'The day the prescriber wants the patient to come back.', on: ['MedicationRequest', 'ServiceRequest', 'RequestGroup'], value: ['date'] },
  'unclear-test': { title: 'Unclear test', description: 'On a draft: true while the prescriber still has to settle which test is meant.', on: ['ServiceRequest'], value: ['boolean'] },
  'form-day': { title: 'Day of the form', description: 'On a draft: the day the form was last worked on.', on: ['RequestGroup'], value: ['date'] },
  'date-picked': { title: 'Date picked', description: 'On a draft: true when the prescriber picked the date, so that it stays on a later day.', on: ['RequestGroup'], value: ['boolean'] },
  'form-finished': { title: 'Form finished', description: 'On a draft: true when the form was printed or left for another patient, so that nobody is reminded of it.', on: ['RequestGroup'], value: ['boolean'] },
  'prescription-notes': { title: 'Notes of the prescription', description: 'On a draft without a medicine that could carry them: the notes of the prescription.', on: ['RequestGroup'], value: ['string'] },
  'lab-notes': { title: 'Notes of the lab request', description: 'On a draft without a test that could carry them: the notes of the lab request.', on: ['RequestGroup'], value: ['string'] },
  'prescription-notes-from': { title: 'Where the prescription notes are from', description: 'On a draft: the date of the earlier prescription that the notes were copied from.', on: ['RequestGroup'], value: ['string'] },
  'lab-notes-from': { title: 'Where the lab notes are from', description: 'On a draft: the date of the earlier lab request that the notes were copied from.', on: ['RequestGroup'], value: ['string'] },
};

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'StructureDefinition'), { recursive: true });
const write = (path: string, value: object) => writeFileSync(join(out, path), `${JSON.stringify(value, null, 2)}\n`);

for (const [id, { title, description, on, value }] of Object.entries(EXTENSIONS)) {
  const url = `${BASE}/StructureDefinition/${id}`;
  write(`StructureDefinition/${id}`, {
    resourceType: 'StructureDefinition',
    id,
    url,
    name: id.split('-').map((word) => word[0]!.toUpperCase() + word.slice(1)).join(''),
    title,
    ...common,
    description,
    fhirVersion: '4.0.1',
    kind: 'complex-type',
    abstract: false,
    context: on.map((expression) => ({ type: 'element', expression })),
    type: 'Extension',
    baseDefinition: 'http://hl7.org/fhir/StructureDefinition/Extension',
    derivation: 'constraint',
    differential: {
      element: [
        { id: 'Extension', path: 'Extension', short: title, definition: description, max: '1' },
        { id: 'Extension.extension', path: 'Extension.extension', max: '0' },
        { id: 'Extension.url', path: 'Extension.url', fixedUri: url },
        { id: 'Extension.value[x]', path: 'Extension.value[x]', min: 1, type: value.map((code) => ({ code, ...(code === 'Reference' && { targetProfile: ['http://hl7.org/fhir/StructureDefinition/Binary'] }) })) },
      ],
    },
  });
}

write('lab-test', {
  resourceType: 'CodeSystem',
  id: 'lab-test',
  url: `${BASE}/lab-test`,
  name: 'LabTest',
  title: 'Lab tests of Rx Builder',
  ...common,
  description: 'The short names by which Rx Builder knows the tests in its own list. They keep a request apart when no LOINC code fits. Each request also has the name of the test as text.',
  caseSensitive: true,
  content: 'not-present',
});
write('item-kind', {
  resourceType: 'CodeSystem',
  id: 'item-kind',
  url: `${BASE}/item-kind`,
  name: 'ItemKind',
  title: 'Kinds of prescribed items of Rx Builder',
  ...common,
  description: 'What the prescriber said a line of the prescription is.',
  caseSensitive: true,
  content: 'complete',
  concept: [
    { code: 'medicine', display: 'Medicine' },
    { code: 'vaccine', display: 'Vaccine' },
    { code: 'device', display: 'Device or supply' },
  ],
});
console.log(`${Object.keys(EXTENSIONS).length} extensions and 2 code systems`);
