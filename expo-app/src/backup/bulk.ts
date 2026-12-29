import type { Binary, Extension, Patient } from 'fhir/r4';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

import { EXTENSION, fromFhir, groupOf, SIGNATURE, toFhir, type Request } from '../fhir/map';
import type { Prescription, Signature } from '../prescription';
import { signatureOf } from '../store/signatures';
import { patientReference } from '../store/types';

/**
 * Saved patients as files, in the file format of the FHIR Bulk Data Access guide 4.0.0: one resource per
 * line, one type per file, and a manifest. No server is involved, so the manifest names its files by their
 * place next to it, where the guide has web addresses. That is the one difference, and README.txt says so.
 */
export interface Records {
  patients: Patient[];
  requests: Request[];
}
type Bytes = Uint8Array<ArrayBuffer>;

/** The file is not one of ours, or not whole. The message is for the doctor. */
export class BackupTrouble extends Error {}
export const TOO_MUCH = 'There is too much for one file. Delete patients you no longer need, then try again.';
export const DAMAGED = 'This backup is damaged or incomplete. Nothing was changed.';
const damaged = () => new BackupTrouble(DAMAGED);

export const MANIFEST = 'manifest.json';
const TYPES = ['Patient', 'MedicationRequest', 'ServiceRequest', 'Binary'] as const;
type Type = (typeof TYPES)[number];
const MANIFEST_TYPE = 'http://hl7.org/fhir/uv/bulkdata/StructureDefinition/BulkDataManifest|4.0.0';
/** Where one file ends, in characters. The guide allows several files of one type, and a phone reads them one by one. */
const PART = 16e6;
/** What a phone can still hold. Nothing larger is written either. */
const MOST = { file: 64e6, all: 200e6, text: 1e6 };
/** On a signature, in place of its picture, which is the same in every request and so has one line of its own. */
const IMAGE = `${EXTENSION}/signature-image`;

const README = `Records from Rx Builder

The files with the ending .ndjson hold one FHIR R4 resource per line, in the file format of the HL7 FHIR Bulk Data Access guide 4.0.0. ${MANIFEST} lists them. They were written by the app itself, not by a server's export operation, so each "url" in ${MANIFEST} is a file name next to it and not a web address.

Patient: name, sex, age as stated, address.
MedicationRequest: one medicine, vaccine or device of a prescription. The category names a vaccine or a device. groupIdentifier holds together what was written at once.
ServiceRequest: one test of a lab request. requisition does the same.
Binary: the picture of a signature. The signature of each request refers to it.
The prescriber and the clinic are contained in each request, as they were on that day.

Addresses that begin with https://rxbuilder.vercel.app/fhir/StructureDefinition/ are the app's own extensions. Each is described at its address.
`;

export interface Manifest {
  manifestType: string;
  transactionTime: string;
  requiresAccessToken: boolean;
  outputFormat: string;
  output: { type: Type; url: string; count: number; fileSize: number }[];
}

const withoutSignature = (resource: Patient | Request): Patient | Request => {
  const rest = resource.extension?.filter((one: Extension) => one.url !== SIGNATURE) ?? [];
  const { extension: _, ...plain } = resource;
  return (rest.length ? { ...plain, extension: rest } : plain) as typeof resource;
};
/** Puts each picture into `images` once. */
function withoutImage(resource: Patient | Request, images: Map<string, Binary>): Patient | Request {
  const signature = resource.resourceType === 'Patient' ? undefined : signatureOf(resource);
  if (!signature?.data) return resource;
  const { data, ...rest } = signature;
  const image = images.get(data) ?? { resourceType: 'Binary', id: resource.id!, contentType: signature.sigFormat!, data };
  images.set(data, image);
  const valueSignature = { ...rest, extension: [{ url: IMAGE, valueReference: { reference: `Binary/${image.id}` } }] };
  return { ...resource, extension: resource.extension!.map((one) => (one.url === SIGNATURE ? { ...one, valueSignature } : one)) } as typeof resource;
}
function withImage(request: Request, images: Map<string, string>): Request {
  const signature = signatureOf(request);
  const image = signature?.extension?.find(({ url }) => url === IMAGE)?.valueReference?.reference;
  if (!signature || image === undefined) return request;
  const data = images.get(image);
  if (!data || signature.data) throw damaged();
  signature.data = data;
  delete signature.extension;
  return request;
}

// Typed or pasted unseen. FHIR does not allow them, but a backup changes nothing.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g;
const forFhir = (_: string, value: unknown) => (typeof value === 'string' ? value.replace(HIDDEN, '') : value);

/** One ZIP file with the files and their manifest. */
export function pack({ patients, requests }: Records, { signatures, forOthers = false, when = new Date().toISOString() }: { signatures: boolean; forOthers?: boolean; when?: string }): Bytes {
  const files: Record<string, Uint8Array> = {};
  const output: Manifest['output'] = [];
  const known = new Set(patients.map((patient) => patientReference(patient.id!)));
  const all: (Patient | Request)[] = [...patients, ...requests.filter((request) => known.has(request.subject.reference ?? ''))];
  const images = new Map<string, Binary>();
  let total = 0;
  for (const type of TYPES) {
    const parts: string[][] = [];
    let size = Infinity;
    for (const resource of type === 'Binary' ? images.values() : all) {
      if (resource.resourceType !== type) continue;
      const own = type === 'Binary' ? resource : signatures ? withoutImage(resource as Request, images) : withoutSignature(resource as Request);
      const line = `${JSON.stringify(own, forOthers ? forFhir : undefined)}\n`;
      if (size + line.length > PART) {
        parts.push([]);
        size = 0;
      }
      parts.at(-1)!.push(line);
      size += line.length;
    }
    parts.forEach((lines, i) => {
      const url = parts.length > 1 ? `${type}.${i + 1}.ndjson` : `${type}.ndjson`;
      const body = strToU8(lines.join(''));
      total += body.length;
      // The list of the files needs some room too.
      if (total > MOST.all - 1e6) throw new BackupTrouble(TOO_MUCH);
      files[url] = body;
      output.push({ type, url, count: lines.length, fileSize: body.length });
    });
  }
  const manifest: Manifest = { manifestType: MANIFEST_TYPE, transactionTime: when, requiresAccessToken: false, outputFormat: 'application/fhir+ndjson', output };
  return zipSync({ [MANIFEST]: strToU8(JSON.stringify(manifest, null, 2)), 'README.txt': strToU8(README), ...files }, { level: 6 }) as Bytes;
}

/** What was written at once for one patient, with when it was saved. */
export interface Group {
  id: string;
  patientId: string;
  saved: string;
  requests: Request[];
}
export interface Found {
  when: string;
  patients: Patient[];
  groups: Group[];
}

/** Reads all of it and checks all of it. Anything unexpected refuses the whole file. */
export function unpack(zip: Uint8Array): Found {
  let total = 0;
  try {
    const files = unzipSync(zip, {
      filter({ name, size, originalSize }) {
        if (name !== MANIFEST && !/^[A-Za-z]+(\.\d+)?\.ndjson$/.test(name)) return false;
        const most = Math.max(size, originalSize);
        total += most;
        if (most > MOST.file || total > MOST.all) throw damaged();
        return true;
      },
    });
    const manifest = JSON.parse(strFromU8(files[MANIFEST]!)) as Manifest;
    const when = instant(manifest.transactionTime);
    const listed = new Set(manifest.output.map(({ url }) => url));
    if (listed.size !== manifest.output.length || Object.keys(files).length !== listed.size + 1) throw damaged();
    const found: Record<Type, unknown[]> = { Patient: [], MedicationRequest: [], ServiceRequest: [], Binary: [] };
    for (const { type, url, count } of manifest.output) {
      const lines = strFromU8(files[url]!).split('\n');
      if (lines.pop() !== '' || lines.length !== count || !TYPES.includes(type)) throw damaged();
      for (const line of lines) {
        const resource = JSON.parse(line) as { resourceType?: string };
        if (resource.resourceType !== type) throw damaged();
        found[type].push(resource);
      }
    }
    const images = new Map((found.Binary as Binary[]).map((image) => [`Binary/${image.id}`, image.data!]));
    if (images.size !== found.Binary.length) throw damaged();
    const requests = ([...found.MedicationRequest, ...found.ServiceRequest] as Request[]).map((request) => withImage(request, images));
    return { when, ...check(found.Patient as Patient[], requests) };
  } catch {
    throw damaged();
  }
}

function check(patients: Patient[], requests: Request[]): Pick<Found, 'patients' | 'groups'> {
  const clean = patients.map((patient) => cleanPatient(patient));
  const byId = new Map(clean.map((patient) => [patient.id!, patient]));
  if (byId.size !== clean.length || new Set(requests.map(({ id }) => id)).size !== requests.length) throw damaged();
  return { patients: clean, groups: groupsOf(requests).map(([id, lines]) => cleanGroup(id, lines, byId)) };
}

/** The records as restoring would accept them, and how many it would not, so that this is known while the originals are still here. */
export function readable({ patients, requests }: Records): Records & { left: number } {
  const clean = new Map<string, Patient>();
  const lines: Request[] = [];
  let left = 0;
  for (const patient of patients) {
    try {
      clean.set(patient.id!, cleanPatient(patient));
    } catch {
      left++;
    }
  }
  for (const [id, own] of groupsOf(requests)) {
    try {
      lines.push(...cleanGroup(id, own, clean).requests);
    } catch {
      left++;
    }
  }
  return { patients: [...clean.values()], requests: lines, left };
}

export function groupsOf(requests: Request[]): [string, Request[]][] {
  const groups = new Map<string, Request[]>();
  for (const request of requests) {
    const id = groupOf(request);
    const lines = groups.get(id);
    if (lines) lines.push(request);
    else groups.set(id, [request]);
  }
  return [...groups];
}

/** Only what the app itself would write comes back: each record is read as a form and written again. */
export function cleanPatient(patient: Patient): Patient {
  const saved = instant(patient.meta?.lastUpdated);
  return toFhir(checked(fromFhir({ patient, requests: [] })), saved).patient;
}
export function cleanGroup(id: string, lines: Request[], patients: Map<string, Patient>): Group {
  const first = lines[0]!;
  const reference = first.subject.reference ?? '';
  const patient = patients.get(reference.replace(/^Patient\//, ''));
  const saved = instant(first.meta?.lastUpdated);
  if (!patient || reference !== patientReference(patient.id!)) throw damaged();
  if (lines.some((line) => line.subject.reference !== reference || line.meta?.lastUpdated !== saved)) throw damaged();
  // The name as it was on that day, which the patient's own record may not have any more.
  const then = { ...patient, name: [{ text: first.subject.display ?? '' }] };
  const rx = checked(fromFhir({ patient: then, requests: lines }));
  if (rx.id !== id || rx.items.length + rx.tests.length !== lines.length) throw damaged();
  if (!rx.signature && first.extension?.some(({ url }) => url === SIGNATURE)) throw damaged();
  const requests = toFhir(rx, saved).requests;
  // One picture in memory, not one for each prescription.
  const [mine, before] = [signatureOf(requests[0]), signatureOf(first)];
  if (mine && mine.data === before?.data) mine.data = before!.data!;
  return { id, patientId: patient.id!, saved, requests };
}

function instant(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) || Number.isNaN(Date.parse(value))) throw damaged();
  return value;
}

const text = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > MOST.text) throw damaged();
  return value;
};
const id = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9.-]{1,64}$/.test(value)) throw damaged();
  return value;
};
const yes = (value: unknown): boolean => {
  if (typeof value !== 'boolean') throw damaged();
  return value;
};

function checked(rx: Prescription): Prescription {
  const { id: own, patientId, patientSex, date, items, tests, printPreparation, signature, ...words } = rx;
  const alone = !items.length && !tests.length;
  if (rx.followUp !== undefined && !/^\d{4}-\d\d-\d\d$/.test(text(rx.followUp))) throw damaged();
  if (date !== '' && !/^\d{4}(-\d\d(-\d\d)?)?$/.test(text(date))) throw damaged();
  return {
    ...(Object.fromEntries(Object.entries(words).map(([name, value]) => [name, text(value)])) as unknown as typeof words),
    id: alone ? '' : id(own),
    patientId: id(patientId),
    patientSex,
    date,
    printPreparation: yes(printPreparation),
    items: items.map(({ key, ...item }) => ({ ...(Object.fromEntries(Object.entries(item).map(([name, value]) => [name, text(value)])) as typeof item), key: id(key) })),
    tests: tests.map((test) => ({
      key: id(test.key),
      test: text(test.test),
      name: text(test.name),
      codes: test.codes.map(({ code, name }) => ({ code: text(code), name: text(name) })),
      preparation: text(test.preparation),
      optional: yes(test.optional),
    })),
    signature: signature && checkedSignature(signature),
  };
}

const between = (value: number, most: number) => {
  if (!Number.isFinite(value) || value < -most || value > most) throw damaged();
};
function checkedSignature(signature: Signature): Signature {
  if (signature.kind === 'strokes') {
    [signature.width, signature.height].forEach((side) => between(side, 1e4));
    if (signature.strokes.reduce((sum, stroke) => sum + stroke.length, 0) > 1e5) throw damaged();
    signature.strokes.forEach((stroke) => stroke.forEach(([x, y, ms]) => (between(x, 1e5), between(y, 1e5), between(ms, 1e8))));
    return signature;
  }
  const data = signature.png.slice(signature.png.indexOf(',') + 1);
  if (data.length > 4e6 || !/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(data)) throw damaged();
  // A small file can claim to be a picture that fills all memory. Its size is in bytes 16 to 24.
  const head = atob(data.slice(0, 32));
  const side = (at: number) => [0, 1, 2, 3].reduce((sum, i) => sum * 256 + head.charCodeAt(at + i), 0);
  if (!side(16) || !side(20) || side(16) > 5000 || side(20) > 5000) throw damaged();
  return signature;
}
