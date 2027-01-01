/** A small SMART App Launch and FHIR server with invented people. It refuses whatever the specification forbids, and writes down why. */
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pair = generateKeyPairSync('rsa', { modulusLength: 2048 });
const encode = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');

type Json = Record<string, any>;

export const PATIENTS: Record<string, Json> = {
  ana: { resourceType: 'Patient', id: 'ana', gender: 'female', birthDate: '1980-03-04', name: [{ use: 'official', family: 'Santos', given: ['Ana'] }], address: [{ line: ['12 Example Street'], city: 'Manila' }] },
  /** Another chart of the same name. */
  ana2: { resourceType: 'Patient', id: 'ana2', gender: 'female', birthDate: '1951-06-07', name: [{ text: 'Ana Santos' }], address: [{ text: '9 Other Street' }] },
  /** Knows an age, but no birth date. */
  leo: { resourceType: 'Patient', id: 'leo', gender: 'male', name: [{ text: 'Leo Cruz' }], address: [{ text: '3 Sample Road' }], extension: [{ url: 'https://rxbuilder.vercel.app/fhir/StructureDefinition/stated-age', valueAge: { value: 52, unit: 'years', system: 'http://unitsofmeasure.org', code: 'a' } }] },
  /** Only the year of birth is known: 58 years ago. */
  mia: { resourceType: 'Patient', id: 'mia', gender: 'female', birthDate: String(new Date().getFullYear() - 58), name: [{ text: 'Mia Cruz' }] },
  ben: { resourceType: 'Patient', id: 'ben', gender: 'male', birthDate: '1990-01-02', name: [{ text: 'Ben Cruz' }] },
};

/** A certificate for this run only. */
export function certificate() {
  const folder = mkdtempSync(join(tmpdir(), 'smart-'));
  try {
    const [key, cert] = [join(folder, 'key.pem'), join(folder, 'cert.pem')];
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } finally {
    rmSync(folder, { recursive: true });
  }
}

export class SmartServer {
  origin = '';
  /** Another address that leads here, as when a test stands in for a public server. */
  as = '';
  get iss() {
    return this.as || `${this.origin}/fhir`;
  }

  // What a test may change.
  clientId = 'rx-builder';
  patient = 'ana';
  smart = true;
  identity = false;
  badSignature = false;
  nameless = false;
  /** Whether the clinician has a clinic in the record. */
  clinic = true;
  /** Another role, at a clinic with an address, is signed in when this is set. */
  at = '';
  licence = '';
  ptr = '';
  s2 = '';
  telecom: { system: 'phone' | 'email'; use: 'work'; value: string }[] = [];
  claims: Json = {};
  expiresIn = 3600;
  /** Turns the scopes asked for into those given. */
  grant = (scope: string) => scope;
  refuseType = '';
  /** Newer kinds that it names in its discovery document and in its CapabilityStatement. */
  offers: string[] = [];
  /** Its CapabilityStatement, where it differs from that. */
  says?: string[];
  /** The error it gives instead of saying what it takes. */
  silentAboutItself: number | 'hang up' = 0;
  /** Stores what comes, but answers as a broken gateway, or with a page and "200 OK". */
  loseAnswer: false | 'gateway' | 'page' = false;
  /** Writes a second copy, whatever the condition says. */
  ignoresConditions = false;
  /** Refuses another order under a used identifier. Else it answers as if that were the same one. */
  conflicts = true;
  /** Answers every search with nothing. */
  hides = false;
  /** Says that a changed order replaces the earlier one, does so, and leaves cancelled ones out of the search. */
  replaces = false;
  /** Says that it takes a medicine as a FHIR Medication. */
  takesMedication = false;
  /** Says that a search without numbers gives the current orders, and gives them. */
  lists = false;
  /** Kinds of order it does not say it can search. */
  unsearchable: string[] = [];
  /** Orders in one page of a search; further ones are behind a `next` link. */
  pageSize = 100;
  /** Names `.ru` and `update`, and lets an order be read and changed by its id, guarded by its version. */
  updates = false;
  /** Says in its CapabilityStatement that orders can be changed, where `updates` is set. */
  saysUpdate = true;
  /** What it answers to the next changes instead of doing them: a status, or `lost` to change and then hang up. */
  puts: (number | 'lost' | 'lost and ended')[] = [];
  /** The changes that arrived. */
  changes: { path: string; match?: string; body: Json }[] = [];
  private versions = new WeakMap<Json, number>();
  /** Changes an order as somebody in the record would. */
  touch(order: Json, values: Json) {
    Object.assign(order, values);
    this.versions.set(order, this.version(order) + 1);
  }
  private version = (order: Json) => this.versions.get(order) ?? 1;
  private scopes = new Map<string, string>();
  /** An order as the record gives it: with its id and version. */
  private saved = (order: Json) => ({ ...order, id: `order-${this.orders.indexOf(order)}`, meta: { versionId: String(this.version(order)) } });
  /** The kind of order whose search fails. */
  failSearch = '';
  /** Milliseconds before any FHIR answer. */
  slow = 0;
  /** Other places than this server for the sign-in page and for the token. */
  signInAt = '';
  tokenAt = '';

  // What happened.
  orders: Json[] = [];
  authorized: URLSearchParams[] = [];
  bundles: Json[] = [];
  mistakes: string[] = [];
  seenReferrers: string[] = [];

  private codes = new Map<string, { asked: URLSearchParams; patient: string }>();
  private tokens = new Set<string>();
  private launches = new Map<string, string>();
  private server!: Server;
  cert?: Buffer;

  /** `back` is where answers go: the page for health records, or the address of the app on a phone. */
  constructor(private app: string, private back = `${app}/ehr.html`, private port = 0) {}

  async start() {
    const own = certificate();
    this.cert = own.cert;
    this.server = createServer(own, (request, response) => {
      this.answer(request, response).catch((error) => {
        this.mistakes.push(String(error));
        response.writeHead(500).end();
      });
    });
    await new Promise<void>((resolve) => this.server.listen(this.port, resolve));
    this.origin = `https://localhost:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() {
    this.server.closeAllConnections();
    return new Promise((resolve) => this.server.close(resolve));
  }

  /** The address a record system opens. */
  launch(patient: string) {
    const launch = randomUUID();
    this.launches.set(launch, patient);
    return `${this.app}/ehr.html?iss=${encodeURIComponent(this.iss)}&launch=${launch}`;
  }
  endAccess = () => this.tokens.clear();

  private refuse(response: ServerResponse, why: string) {
    this.mistakes.push(why);
    this.json(response, 400, { error: 'invalid_request', error_description: why });
  }
  private json(response: ServerResponse, status: number, body: unknown) {
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
  }

  private async answer(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url!, this.origin);
    if (request.headers.referer) this.seenReferrers.push(request.headers.referer);
    response.setHeader('Access-Control-Allow-Origin', this.app);
    response.setHeader('Access-Control-Allow-Headers', `authorization, content-type${this.updates ? ', if-match' : ''}`);
    if (this.updates) response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT');
    if (request.method === 'OPTIONS') return void response.writeHead(204).end();
    let body = '';
    for await (const chunk of request) body += chunk;

    if (url.pathname === '/fhir/.well-known/smart-configuration' && this.smart) {
      return this.json(response, 200, {
        issuer: this.origin,
        authorization_endpoint: `${this.signInAt || this.origin}/authorize`,
        token_endpoint: `${this.tokenAt || this.signInAt || this.origin}/token`,
        code_challenge_methods_supported: ['S256'],
        ...(this.identity && { jwks_uri: this.origin + '/keys' }),
        capabilities: [...(this.identity ? ['sso-openid-connect'] : []), 'launch-ehr', 'launch-standalone', 'client-public', 'permission-v2'],
        ...((this.offers.length || this.updates) && { scopes_supported: ['launch', ...this.offers.map((type) => `patient/${type}.cs`), ...(this.updates ? ['patient/MedicationRequest.ru', 'patient/ServiceRequest.ru'] : [])] }),
      });
    }
    if (url.pathname === '/keys') return this.json(response, 200, { keys: [pair.publicKey.export({ format: 'jwk' })] });
    if (url.pathname === '/authorize') return this.authorize(url.searchParams, response);
    if (url.pathname === '/token') return this.token(new URLSearchParams(body), response);
    if (url.pathname.startsWith('/fhir')) await new Promise((resolve) => setTimeout(resolve, this.slow));
    if (url.pathname.startsWith('/fhir')) return this.fhir(request, url, body, response);
    response.writeHead(404).end();
  }

  /** The sign-in page, with a link for each answer. */
  private authorize(asked: URLSearchParams, response: ServerResponse) {
    this.authorized.push(asked);
    const scopes = (asked.get('scope') ?? '').split(' ');
    const launch = asked.get('launch');
    if (asked.get('response_type') !== 'code') return this.refuse(response, 'response_type');
    if (asked.get('client_id') !== this.clientId) return this.refuse(response, 'client_id');
    if (asked.get('redirect_uri') !== this.back) return this.refuse(response, 'redirect_uri');
    if (asked.get('aud') !== this.iss) return this.refuse(response, 'aud');
    if (asked.get('code_challenge_method') !== 'S256' || !asked.get('code_challenge')) return this.refuse(response, 'PKCE');
    if ((asked.get('state') ?? '').length < 22) return this.refuse(response, 'state');
    if (scopes.includes('launch') !== Boolean(launch) || scopes.includes('launch/patient') === Boolean(launch)) return this.refuse(response, 'launch scope');
    const patient = launch ? this.launches.get(launch) : this.patient;
    if (patient === undefined) return this.refuse(response, 'unknown launch');
    if (launch) this.launches.delete(launch);
    const code = randomUUID();
    this.codes.set(code, { asked, patient });
    const back = (values: Record<string, string>) => `${this.back}?${new URLSearchParams({ ...values, state: asked.get('state')! }).toString().replaceAll('&', '&amp;')}`;
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(
      `<!doctype html><title>Sample record</title><h1>Sample record</h1><a href="${back({ code, iss: this.origin })}">Allow</a> <a href="${back({ error: 'access_denied' })}">Deny</a> <a href="${back({ code }).replace(/state=[^&"]+/, 'state=other')}">Forge</a>`,
    );
  }

  private token(body: URLSearchParams, response: ServerResponse) {
    const given = this.codes.get(body.get('code') ?? '');
    this.codes.delete(body.get('code') ?? '');
    if (!given) return this.refuse(response, 'code unknown or used twice');
    if (body.get('client_id') !== this.clientId || body.get('client_secret')) return this.refuse(response, 'token client');
    if (body.get('redirect_uri') !== given.asked.get('redirect_uri')) return this.refuse(response, 'token redirect_uri');
    const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url');
    if (challenge !== given.asked.get('code_challenge')) return this.refuse(response, 'code_verifier');
    const token = `secret-${randomUUID()}`;
    this.tokens.add(token);
    this.scopes.set(token, this.grant(given.asked.get('scope')!));
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: this.origin, sub: 'account', aud: this.clientId, nonce: given.asked.get('nonce'), iat: now, exp: now + 300, fhirUser: this.iss + `/PractitionerRole/${this.at ? `role-${this.at}` : 'r1'}`, ...this.claims };
    const input = encode({ alg: 'RS256' }) + '.' + encode(claims);
    this.json(response, 200, {
      ...(this.identity && { id_token: input + '.' + sign('sha256', Buffer.from(this.badSignature ? 'different' : input), pair.privateKey).toString('base64url') }),
      access_token: token, token_type: 'Bearer', expires_in: this.expiresIn, scope: this.grant(given.asked.get('scope')!),
      ...(given.patient && { patient: given.patient }), encounter: 'visit-1',
    });
  }

  private fhir(request: IncomingMessage, url: URL, body: string, response: ServerResponse) {
    const problem = (diagnostics: string) => ({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: 'processing', diagnostics }] });
    if (!this.tokens.has((request.headers.authorization ?? '').replace('Bearer ', ''))) return this.json(response, 401, problem('Token expired'));
    if (url.pathname === '/fhir/metadata' && this.silentAboutItself === 'hang up') return void response.destroy();
    if (url.pathname === '/fhir/metadata' && this.silentAboutItself) return this.json(response, this.silentAboutItself as number, problem('No answer'));
    if (url.pathname === '/fhir/metadata') return this.json(response, 200, { resourceType: 'CapabilityStatement', rest: [{ mode: 'server', resource: [...new Set([...(this.says ?? this.offers), 'MedicationRequest', 'ServiceRequest'])].filter((type) => !this.unsearchable.includes(type)).map((type) => ({ type, interaction: [{ code: 'create' }, { code: 'search-type' }, ...(this.updates && this.saysUpdate ? [{ code: 'read' }, { code: 'update' }] : [])] })) }] });
    if (url.pathname === '/fhir/PractitionerRole/r1') return this.json(response, 200, { resourceType: 'PractitionerRole', id: 'r1', practitioner: { reference: 'Practitioner/p1' }, ...(this.telecom.length && { telecom: this.telecom }), ...(this.clinic && { organization: { display: 'Sample Clinic' } }) });
    if (url.pathname === '/fhir/Practitioner/p1') return this.json(response, 200, { resourceType: 'Practitioner', id: 'p1', ...(!this.nameless && { name: [{ text: 'Alex Example' }] }), identifier: Object.entries({ 'prc-licence': this.licence, ptr: this.ptr, s2: this.s2 }).filter(([, value]) => value).map(([name, value]) => ({ system: `https://rxbuilder.vercel.app/fhir/${name}`, value })) });
    const [, type, at] = /^\/fhir\/(PractitionerRole\/role|Organization\/clinic)-(\w+)$/.exec(url.pathname) ?? [];
    if (at && type!.startsWith('Organization')) return this.json(response, 200, { resourceType: 'Organization', id: `clinic-${at}`, name: `${at} Clinic`, address: [{ text: `1 ${at} Road` }] });
    if (at) return this.json(response, 200, { resourceType: 'PractitionerRole', id: `role-${at}`, practitioner: { reference: 'Practitioner/p1' }, organization: { reference: `Organization/clinic-${at}`, display: `${at} Clinic` }, specialty: [{ text: 'Cardiology', coding: [{ system: 'http://snomed.info/sct', code: '394579002' }] }, { text: 'Internal Medicine' }] });
    const patient = PATIENTS[/^\/fhir\/Patient\/(\w+)$/.exec(url.pathname)?.[1] ?? ''];
    if (request.method === 'GET' && patient) return this.json(response, 200, patient);
    const [, ofType, id] = /^\/fhir\/(MedicationRequest|ServiceRequest)\/([\w-]+)$/.exec(url.pathname) ?? [];
    if (ofType && this.updates) {
      const order = this.orders.find((one, at) => `order-${at}` === id && one.resourceType === ofType);
      if (request.method === 'GET') return order ? this.json(response, 200, this.saved(order)) : this.json(response, 404, problem('No such order'));
      const asked = JSON.parse(body) as Json;
      const match = request.headers['if-match'] as string | undefined;
      this.changes.push({ path: url.pathname, body: asked, ...(match && { match }) });
      const granted = (this.scopes.get((request.headers.authorization ?? '').replace('Bearer ', '')) ?? '').split(' ');
      if (!granted.includes(`patient/${ofType}.ru`)) {
        this.mistakes.push('changed without permission');
        return this.json(response, 403, problem('No permission'));
      }
      const forced = this.puts.shift();
      if (typeof forced === 'number') return this.json(response, forced, problem(`Answer ${forced}.`));
      if (!match) return this.json(response, 428, problem('Say which version.'));
      if (!order) return this.json(response, 404, problem('No such order'));
      const wanted = ofType === 'MedicationRequest' ? 'cancelled' : 'revoked';
      const { status, statusReason: reason, meta: _, ...rest } = asked;
      // The order of the checks is the one of the contract: a wrong request, a repeat, an old version, then a difference.
      const badReason = reason !== undefined && (ofType !== 'MedicationRequest' || typeof reason.text !== 'string' || reason.text.length > 500 || Object.keys(reason).length > 1);
      if (status !== wanted || badReason) {
        this.mistakes.push('a wrong status or reason');
        return this.json(response, 422, problem('Not a removal.'));
      }
      if (order.status === wanted) return this.json(response, 200, this.saved(order));
      if (match !== `W/"${this.version(order)}"`) return this.json(response, 412, problem('Another version.'));
      const { status: __, statusReason: ___, meta: ____, ...kept } = this.saved(order) as Json;
      if (JSON.stringify(rest) !== JSON.stringify(kept)) {
        this.mistakes.push('changed more than the status');
        return this.json(response, 422, problem('Only the status may change.'));
      }
      if (order.status !== 'active') return this.json(response, 409, problem('Not active.'));
      this.touch(order, { status });
      if (forced === 'lost and ended') this.tokens.clear();
      if (forced === 'lost' || forced === 'lost and ended') return void response.destroy();
      return this.json(response, 200, this.saved(order));
    }
    const kind = /^\/fhir\/(MedicationRequest|ServiceRequest|DeviceRequest|DocumentReference)$/.exec(url.pathname)?.[1];
    if (request.method === 'GET' && kind) {
      if (kind === this.failSearch) return this.json(response, 500, problem('No answer'));
      const wanted = url.searchParams.get('identifier')?.split(',');
      if (!wanted && !this.lists) return this.json(response, 400, problem('Search by order number.'));
      const entry = this.orders
        .filter((order) => order.status !== 'cancelled' && order.status !== 'revoked')
        .filter((order) => order.resourceType === kind && order.subject.reference === `Patient/${url.searchParams.get('patient')}`)
        .filter((order) => !wanted || wanted.includes(`${order.identifier?.[0].system}|${order.identifier?.[0].value}`))
        // As a record gives it back, with what it adds itself.
        // One that can be changed is given exactly as saved, so that a change can be compared with it.
        .map((order) => ({ resource: this.updates ? this.saved(order) : { ...this.saved(order), ...(order.requester && { requester: { ...order.requester, display: 'Name in the record', identifier: { value: '1' } } }) } }))
        .slice(0, this.hides ? 0 : undefined);
      const from = Number(url.searchParams.get('from') ?? 0);
      const shown = entry.slice(from, from + this.pageSize);
      const rest = new URLSearchParams(url.searchParams);
      rest.set('from', String(from + this.pageSize));
      const link = from + this.pageSize < entry.length ? [{ relation: 'next', url: `${this.iss}/${kind}?${rest}` }] : undefined;
      const tag = [this.replaces && 'replaces-orders', this.lists && 'lists-orders', this.takesMedication && 'takes-medication'].filter(Boolean).map((code) => ({ system: 'https://vitalscribe.vercel.app/fhir', code }));
      return this.json(response, 200, { resourceType: 'Bundle', type: 'searchset', ...(tag.length && { meta: { tag } }), ...(link && { link }), entry: shown });
    }
    if (request.method !== 'POST' || url.pathname !== '/fhir') return this.json(response, 404, problem('Not found'));

    const bundle = JSON.parse(body) as Json;
    this.bundles.push(bundle);
    if (bundle.type !== 'batch') return this.refuse(response, 'bundle type');
    const entry = bundle.entry.map(({ resource, request: { url: type, ifNoneExist } }: Json) => {
      if (type === this.refuseType) return { response: { status: '422 Unprocessable Entity', outcome: problem('This clinic takes no such orders.') } };
      const wanted = new URLSearchParams(ifNoneExist);
      const there = !this.ignoresConditions && this.orders.find((order) => (!this.replaces || order.status !== 'cancelled') && order.subject.reference === wanted.get('subject') && `${order.identifier[0].system}|${order.identifier[0].value}` === wanted.get('identifier'));
      if (there && this.replaces && JSON.stringify(there) !== JSON.stringify(resource)) {
        there.status = 'cancelled';
        this.orders.push(resource);
        return { response: { status: '201 Created' } };
      }
      if (there && this.conflicts && JSON.stringify(there) !== JSON.stringify(resource)) return { response: { status: '409 Conflict', outcome: problem('This number has another order.') } };
      if (!there) this.orders.push(resource);
      return { response: { status: there ? '200 OK' : '201 Created' } };
    });
    if (this.loseAnswer === 'gateway') return void response.writeHead(504).end();
    if (this.loseAnswer) return void response.writeHead(200, { 'Content-Type': 'text/html' }).end('<h1>Please wait</h1>');
    this.json(response, 200, { resourceType: 'Bundle', type: 'batch-response', entry });
  }
}
