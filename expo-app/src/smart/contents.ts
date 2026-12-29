import type { Organization, Practitioner, PractitionerRole } from 'fhir/r4';

import { inWords } from '../dates';
import { CVX } from '../fhir/cvx';
import { dosageInWords } from '../fhir/dosage';
import { fromBase64, type Order } from './orders';

/** What one order says, read from what is sent and not from the form, so that nothing goes unseen. */
export function contentsOfOrder({ resource }: Order): string[] {
  const said: (string | undefined | false)[] = [];
  if (resource.resourceType === 'MedicationRequest') {
    const { value, unit } = resource.dispenseRequest?.quantity ?? {};
    const quantity = [value, unit].filter((part) => part !== undefined).join(' ');
    said.push(quantity && `Quantity: ${quantity}`, ...(resource.dosageInstruction ?? []).map(({ text }) => text && `Sig: ${text}`));
    // The words above are what counts. Only a reading that adds something is shown, and it can be checked here.
    const read = (resource.dosageInstruction ?? []).map(dosageInWords).filter(Boolean);
    said.push(...read.map((words) => `Also as data: ${words}`));
    said.push(...(resource.medicationCodeableConcept?.coding ?? []).map(({ system, code, display }) => code && (system === CVX ? `Vaccine code (CVX): ${code} ${display}` : `FDA registration: ${code}`)));
  } else if (resource.resourceType === 'DeviceRequest') {
    const { value, unit } = resource.parameter?.[0]?.valueQuantity ?? {};
    const quantity = [value, unit].filter((part) => part !== undefined).join(' ');
    said.push(quantity && `Quantity: ${quantity}`, ...(resource.codeCodeableConcept?.coding ?? []).map(({ code }) => code && `FDA registration: ${code}`));
  } else if (resource.resourceType === 'DocumentReference') {
    said.push(...resource.content.map(({ attachment }) => fromBase64(attachment.data!)));
  } else if (resource.occurrenceDateTime) {
    said.push(inWords(resource.occurrenceDateTime));
  } else {
    said.push(resource.patientInstruction && `Preparation: ${resource.patientInstruction}`);
    const codes = [resource.code, ...(resource.orderDetail ?? [])].flatMap((concept) => concept?.coding ?? []);
    said.push(...codes.map(({ system, code, display }) => system === 'http://loinc.org' && ['LOINC:', code, display].filter(Boolean).join(' ')));
  }
  if (resource.resourceType !== 'DocumentReference') said.push(...(resource.note ?? []).map(({ text }) => `Notes: ${text}`));
  return said.filter((line): line is string => Boolean(line));
}

/** What every order carries: who prescribed, how to reach them, and the date. */
export function contentsOfAll([order]: Order[]): string[] {
  if (!order) return [];
  const { contained = [] } = order.resource;
  const authoredOn = 'authoredOn' in order.resource ? order.resource.authoredOn : undefined;
  const find = <T,>(type: string) => contained.find(({ resourceType }) => resourceType === type) as T | undefined;
  const doctor = find<Practitioner>('Practitioner');
  const role = find<PractitionerRole>('PractitionerRole');
  const clinic = find<Organization>('Organization');
  const numbers = (doctor?.identifier ?? []).map(({ system = '', value }) => `${{ 'prc-licence': 'PRC', ptr: 'PTR', s2: 'S2' }[system.split('/').at(-1)!] ?? 'Number'} ${value}`);
  const parts = [
    ['Prescriber', [doctor?.name?.[0]?.text, ...new Set((role?.specialty ?? []).flatMap(({ text, coding }) => [text, ...(coding ?? []).map(({ display }) => display)])), ...numbers]],
    ['Contact', (role?.telecom ?? []).map(({ value }) => value)],
    ['Clinic', [clinic?.name, clinic?.address?.[0]?.text]],
    ['Date', [authoredOn]],
  ] as const;
  return parts.flatMap(([title, values]) => {
    const said = values.filter(Boolean).join(', ');
    return said ? [`${title}: ${said}`] : [];
  });
}
