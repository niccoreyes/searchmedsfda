/**
 * Trial: answers /fhir/… from the Helios terminology server. The function starts it on this machine only, with a copy
 * of the database that the build made, and lets through nothing that could change it.
 */
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, createReadStream, createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGunzip } from 'node:zlib';

const PORT = 8090;
const LOCAL = `http://127.0.0.1:${PORT}`;
const LARGEST_BODY = 1_000_000;
const OPERATIONS = /^\/((CodeSystem(\/[^/$]+)?\/\$(lookup|validate-code|subsumes))|(ValueSet(\/[^/$]+)?\/\$(expand|validate-code|batch-validate-code))|(ConceptMap(\/[^/$]+)?\/\$translate))?$/;

async function start(): Promise<void> {
  const from = join(process.cwd(), 'expo-app/hts');
  const began = Date.now();
  await pipeline(createReadStream(join(from, 'hts.db.gz')), createGunzip(), createWriteStream('/tmp/hts.db'));
  copyFileSync(join(from, 'hts'), '/tmp/hts');
  chmodSync('/tmp/hts', 0o755);
  const unpacked = Date.now();
  const server = spawn('/tmp/hts', ['run', '--port', String(PORT), '--database-url', '/tmp/hts.db', '--log-level', 'warn'], { env: { ...process.env, HTS_UI_ENABLED: 'false' }, stdio: 'inherit' });
  server.on('exit', () => (ready = undefined));
  for (let left = 600; left > 0; left -= 1) {
    if (await fetch(`${LOCAL}/health`).then((r) => r.ok, () => false)) {
      console.log(`Helios ready: unpacked in ${unpacked - began} ms, started in ${Date.now() - unpacked} ms`);
      return;
    }
    await new Promise((done) => setTimeout(done, 50));
  }
  throw new Error('Helios did not start.');
}

let ready: Promise<void> | undefined;

const open = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Accept, Content-Type, Prefer' };
const refuse = (status: number, diagnostics: string) =>
  Response.json({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'not-supported', diagnostics }] }, { status, headers: { ...open, 'Cache-Control': 'no-store' } });

async function answer(request: Request): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  const raw = pathname.startsWith('/fhir') ? pathname.slice('/fhir'.length) : `/${searchParams.get('fhirPath') ?? ''}`;
  const path = decodeURIComponent(raw) || '/';
  searchParams.delete('fhirPath');
  const method = request.method;
  if (method === 'OPTIONS') return new Response(null, { status: 204, headers: open });
  const reads = method === 'GET' || method === 'HEAD';
  if (!reads && !(method === 'POST' && OPERATIONS.test(path))) return refuse(405, 'This service can only be read.');
  if (path.includes('..') || path.startsWith('/import')) return refuse(404, 'Not found.');
  // A search would send every code of a list, which is more than one answer can hold.
  if (reads && /^\/(CodeSystem|ValueSet|ConceptMap)\/?$/.test(path)) searchParams.set('_summary', 'true');
  const body = method === 'POST' ? await request.text() : undefined;
  if (body && body.length > LARGEST_BODY) return refuse(413, 'The body is too large.');
  await (ready ??= start().catch((error) => ((ready = undefined), Promise.reject(error))));
  const headers = new Headers();
  for (const name of ['accept', 'content-type']) if (request.headers.get(name)) headers.set(name, request.headers.get(name)!);
  const query = searchParams.size ? `?${searchParams}` : '';
  // The base address alone has no read in Helios: a browser gets what the server can do.
  const target = reads && path === '/' ? '/metadata' : path;
  const response = await fetch(`${LOCAL}${encodeURI(target)}${query}`, { method, headers, body });
  const out = new Headers(open);
  const type = response.headers.get('content-type');
  if (type) out.set('Content-Type', type);
  return new Response(response.body, { status: response.status, headers: out });
}

export { answer as GET, answer as HEAD, answer as OPTIONS, answer as POST, answer as PUT, answer as PATCH, answer as DELETE };
