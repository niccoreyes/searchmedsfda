const TYPES = ['MedicationRequest', 'ServiceRequest'] as const;
/** Asked for only from a server that names them, because some refuse a sign-in with a scope they do not know. */
const NEWER = ['DeviceRequest', 'DocumentReference'] as const;
export type NewerType = (typeof NEWER)[number];
export type OrderType = (typeof TYPES)[number] | NewerType;

/**
 * One patient's name and address, and writing orders for that patient. Search stands beside create,
 * because the server looks for an order it already has before it writes one.
 */
export function wantedScopes(capabilities: string[], fromRecord: boolean, identity = false, supported: string[] = []): string {
  const newer = capabilities.includes('permission-v2') || !capabilities.includes('permission-v1');
  return [
    fromRecord ? 'launch' : 'launch/patient',
    ...(identity ? ['openid', 'fhirUser'] : []),
    newer ? 'patient/Patient.r' : 'patient/Patient.read',
    ...TYPES.flatMap((type) => (newer ? [`patient/${type}.cs`] : [`patient/${type}.read`, `patient/${type}.write`])),
    // Changing an order, which removing one is, only where the server names a scope that covers it.
    ...(newer ? TYPES.filter((type) => supported.some((scope) => mayUpdate(scope, type))).map((type) => `patient/${type}.ru`) : []),
    ...(newer ? NEWER.map((type) => `patient/${type}.cs`).filter((scope) => supported.includes(scope)) : []),
  ].join(' ');
}

/** Whether the scopes that were granted let the app write this kind of order. A server that names none gave what was asked. */
export function mayWrite(granted: string, type: OrderType): boolean {
  if (!granted.trim()) return true;
  return granted.split(/\s+/).some((scope) => {
    const [, resource, access] = /^(?:patient|user)\/(\*|\w+)\.(\*|[a-z]+)(?:\?.*)?$/.exec(scope) ?? [];
    return (resource === '*' || resource === type) && (access === '*' || access === 'write' || /^(?=.*c)c?r?u?d?s?$/.test(access ?? ''));
  });
}

/** Whether the scopes that were granted let the app search for this kind. Reading for orders needs no right to write. */
export function maySearch(granted: string, type: OrderType): boolean {
  if (!granted.trim()) return true;
  return granted.split(/\s+/).some((scope) => {
    const [, resource, access] = /^(?:patient|user)\/(\*|\w+)\.(\*|[a-z]+)(?:\?.*)?$/.exec(scope) ?? [];
    return (resource === '*' || resource === type) && (access === '*' || access === 'read' || /^c?r?u?d?s$/.test(access ?? ''));
  });
}

/** Whether an order of this kind may be changed. Only on a grant that says so: a server that names none has offered nothing. */
export function mayUpdate(granted: string, type: OrderType): boolean {
  return granted.split(/\s+/).some((scope) => {
    const [, resource, access] = /^(?:patient|user)\/(\*|\w+)\.(\*|[a-z]+)(?:\?.*)?$/.exec(scope) ?? [];
    return (resource === '*' || resource === type) && (access === '*' || access === 'write' || /^c?r?ud?s?$/.test(access ?? ''));
  });
}

interface Capabilities {
  rest?: { mode?: string; resource?: { type?: string; interaction?: { code?: string }[] }[] }[];
}

/** The newer kinds of which the server both gave the scope by name and says that it takes new ones. */
export const newerGranted = (granted: string) => NEWER.filter((type) => granted.trim() && mayWrite(granted, type));
export const offeredBy = (granted: string, says: Capabilities | undefined): NewerType[] =>
  newerGranted(granted).filter((type) => says?.rest?.some(({ mode, resource }) => mode === 'server' && resource?.some((one) => one.type === type && one.interaction?.some(({ code }) => code === 'create'))));
