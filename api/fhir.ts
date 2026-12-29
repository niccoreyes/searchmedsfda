/**
 * Answers /fhir/…: the public, read-only terminology service for medicines, vaccines and devices registered in the
 * Philippines. What it does is in expo-app/src/terminology; the build puts it, with its data, into expo-app/server.
 * With TERMINOLOGY_OFF set, it is closed and the rest of the website is not touched.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// @ts-ignore: made by the build
import { handle, load } from '../expo-app/server/web.mjs';

let service: unknown;
const ready = () => (service ??= load(readFileSync(join(process.cwd(), 'expo-app/server/terminology.json.gz'))));

async function answer(request: Request): Promise<Response> {
  if (process.env.TERMINOLOGY_OFF) {
    return Response.json({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'transient', diagnostics: 'This service is closed for now.' }] }, { status: 503, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'Retry-After': '86400' } });
  }
  const { pathname, searchParams } = new URL(request.url);
  // The host hands over the address before the rewrite or after it.
  const path = pathname.startsWith('/fhir') ? pathname.slice('/fhir'.length) : `/${searchParams.get('fhirPath') ?? ''}`;
  searchParams.delete('fhirPath');
  return handle(request, path, searchParams, ready);
}

export { answer as GET, answer as HEAD, answer as OPTIONS, answer as POST, answer as PUT, answer as PATCH, answer as DELETE };
