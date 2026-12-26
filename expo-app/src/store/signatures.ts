import { SIGNATURE, type Request } from '../fhir/map';

export const signatureOf = (request: Request | undefined) => request?.extension?.find(({ url }) => url === SIGNATURE)?.valueSignature;

/** Every line has the picture of the signature. Thousands of copies would fill a phone's memory, so equal ones become one. */
export function shareSignatures() {
  const known = new Map<string, string>();
  return (request: Request): Request => {
    const signature = signatureOf(request);
    if (!signature?.data) return request;
    const same = known.get(signature.data);
    if (same) signature.data = same;
    else known.set(signature.data, signature.data);
    return request;
  };
}
