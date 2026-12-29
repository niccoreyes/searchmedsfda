/** The service as the host calls it: a request in, a response out. */
import { gunzipSync } from 'node:zlib';

import { BASE } from '../fhir/map';
import { decode, service, type Service } from './service';
import type { Table } from './table';

const OPEN = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Accept, Content-Type, Prefer',
  'Access-Control-Expose-Headers': 'Location, ETag',
  'Access-Control-Max-Age': '86400',
  'X-Content-Type-Options': 'nosniff',
};
const TYPE = 'application/fhir+json; charset=utf-8';
/** The network of the host keeps an answer until the next version is published, a client for an hour. */
const KEPT = { 'Cache-Control': 'public, max-age=3600', 'CDN-Cache-Control': 'public, max-age=31536000', Vary: 'Accept' };
const LARGEST_BODY = 1_000_000;

const problem = (status: number, code: string, diagnostics: string) =>
  new Response(JSON.stringify({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code, diagnostics }] }), { status, headers: { ...OPEN, 'Content-Type': TYPE, 'Cache-Control': 'no-store' } });

const wantsOther = (accept: string | null) => Boolean(accept?.trim()) && !/json|\*\/\*|application\/\*|text\/html/i.test(accept!);

export const load = (packed: Uint8Array): Service => service(JSON.parse(gunzipSync(packed).toString('utf8')) as Table);

/** `path` is what comes after /fhir. */
export async function handle(request: Request, path: string, query: URLSearchParams, ready: () => Service): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: OPEN });
  let body: unknown;
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > LARGEST_BODY) return problem(413, 'too-long', 'The body is too large.');
    if (/x-www-form-urlencoded/i.test(request.headers.get('content-type') ?? '')) query = new URLSearchParams([...query, ...new URLSearchParams(text)]);
    else if (text.trim()) {
      try {
        body = JSON.parse(text);
      } catch {
        return problem(400, 'structure', 'The body is not JSON.');
      }
    }
  }
  // A form may say the format too.
  const format = query.get('_format');
  if (format ? !/json/i.test(format) : wantsOther(request.headers.get('accept'))) return problem(406, 'not-supported', 'Only JSON is offered: application/fhir+json.');
  try {
    const answer = ready().respond({ method: request.method, path: decode(path), query, body });
    const good = answer.status === 200 && request.method !== 'POST';
    return new Response(request.method === 'HEAD' ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: { ...OPEN, 'Content-Type': TYPE, ...(good ? KEPT : { 'Cache-Control': 'no-store' }), ...(answer.location && { Location: answer.location.replace(BASE, new URL(request.url).origin + '/fhir') }), ...(answer.status === 405 && { Allow: 'GET, HEAD, POST, OPTIONS' }) },
    });
  } catch (error) {
    // What was asked is not written down.
    console.error(`The terminology service failed: ${(error as Error).name}`);
    return problem(500, 'exception', 'Something went wrong here.');
  }
}
