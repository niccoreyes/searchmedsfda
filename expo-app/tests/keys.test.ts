/** @jest-environment node */
import {
  createEnvelope, ITERATIONS, nameOf, openForm, openRecord, openWithPassphrase, sealForm, sealRecord, withNewPassphrase, WrongPassphrase,
} from '../src/store/keys.web';

const PASSPHRASE = 'correct horse battery';
const PATIENT = { resourceType: 'Patient', id: 'p1', name: [{ text: 'Maria Santos' }] };
const text = (value: unknown) => JSON.stringify(value, (_, v) => (v instanceof Uint8Array ? Buffer.from(v).toString('latin1') : v));

test('only the passphrase opens the keys, however its accents were typed', async () => {
  const { envelope } = await createEnvelope('contraseña larga');
  expect(envelope.passphrase!.iterations).toBe(ITERATIONS);
  await expect(openWithPassphrase(envelope, 'contrasena larga')).rejects.toThrow(WrongPassphrase);
  const keys = await openWithPassphrase(envelope, 'contraseña larga'.normalize('NFD'));
  for (const key of Object.values(keys)) expect(key.extractable).toBe(false);
});

test('changing the passphrase keeps the records readable and refuses the old one', async () => {
  const { envelope } = await createEnvelope(PASSPHRASE);
  const sealed = await sealRecord(await openWithPassphrase(envelope, PASSPHRASE), PATIENT, 'patient');
  await expect(withNewPassphrase(envelope, 'not the passphrase', 'another long one')).rejects.toThrow(WrongPassphrase);
  const changed = await withNewPassphrase(envelope, PASSPHRASE, 'another long one');
  await expect(openWithPassphrase(changed, PASSPHRASE)).rejects.toThrow(WrongPassphrase);
  expect(await openRecord(await openWithPassphrase(changed, 'another long one'), sealed, 'patient')).toEqual(PATIENT);
  expect(changed.passphrase!.salt).not.toEqual(envelope.passphrase!.salt);
});

test('weaker settings or another vault’s identity in the stored keys are noticed', async () => {
  const { envelope } = await createEnvelope(PASSPHRASE);
  await expect(openWithPassphrase({ ...envelope, id: 'other' }, PASSPHRASE)).rejects.toThrow();
  await expect(openWithPassphrase({ ...envelope, passphrase: { ...envelope.passphrase!, iterations: 1 } }, PASSPHRASE)).rejects.toThrow();
});

test('a record has a new nonce every time, hides its text and is tied to its place', async () => {
  const keys = await openWithPassphrase((await createEnvelope(PASSPHRASE)).envelope, PASSPHRASE);
  const [mine, other] = [await nameOf(keys, 'patient', 'p1'), await nameOf(keys, 'patient', 'p2')];
  const sealed = await Promise.all(Array.from({ length: 200 }, () => sealRecord(keys, PATIENT, 'patient', mine)));
  expect(new Set(sealed.map(({ iv }) => iv.join())).size).toBe(200);
  expect(text(sealed)).not.toMatch(/Maria|Patient/);
  await expect(openRecord(keys, sealed[0]!, 'patient', other)).rejects.toThrow();
  await expect(openRecord(keys, sealed[0]!, 'prescription', mine)).rejects.toThrow();
  const cut = { ...sealed[0]!, data: sealed[0]!.data.map((b, i) => (i ? b : b ^ 1)) };
  await expect(openRecord(keys, cut, 'patient', mine)).rejects.toThrow();
});

test('a form is put away without any key and opened only with them', async () => {
  const { envelope } = await createEnvelope(PASSPHRASE);
  const sealed = await sealForm(envelope, PATIENT);
  expect(text(sealed)).not.toMatch(/Maria/);
  expect(await openForm(envelope, await openWithPassphrase(envelope, PASSPHRASE), sealed)).toEqual(PATIENT);
  const { envelope: other } = await createEnvelope(PASSPHRASE);
  await expect(openForm(envelope, await openWithPassphrase(other, PASSPHRASE), sealed)).rejects.toThrow();
});
