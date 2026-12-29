const TYPES = ['MedicationRequest', 'ServiceRequest'] as const;
export type OrderType = (typeof TYPES)[number];

/**
 * One patient's name and address, and writing orders for that patient. Search stands beside create,
 * because the server looks for an order it already has before it writes one.
 */
export function wantedScopes(capabilities: string[], fromRecord: boolean, identity = false): string {
  const newer = capabilities.includes('permission-v2') || !capabilities.includes('permission-v1');
  return [
    fromRecord ? 'launch' : 'launch/patient',
    ...(identity ? ['openid', 'fhirUser'] : []),
    newer ? 'patient/Patient.r' : 'patient/Patient.read',
    ...TYPES.flatMap((type) => (newer ? [`patient/${type}.cs`] : [`patient/${type}.read`, `patient/${type}.write`])),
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
