const server = (answers: Record<string, () => Promise<unknown>>) => {
  const asked: string[] = [];
  global.fetch = ((url: string) => {
    const host = new URL(url).host;
    asked.push(host);
    return answers[host]!();
  }) as unknown as typeof fetch;
  return asked;
};
const good = () => Promise.resolve({ ok: true, json: async () => ({ expansion: { contains: [{ display: 'Metformin' }] } }) });
const down = () => Promise.resolve({ ok: false, status: 503 });
const FIRST = 'tx.fhirlab.net';
const SECOND = 'tx.ontoserver.csiro.au';

/** As when the app starts: no server is known to be down. */
const fresh = () => {
  jest.resetModules();
  const { askServer } = require('../src/sig/terminology') as typeof import('../src/sig/terminology');
  return askServer(new AbortController().signal);
};
afterEach(() => jest.useRealTimers());

test('only FHIRLab is asked while it answers', async () => {
  const asked = server({ [FIRST]: good, [SECOND]: good });
  const ask = fresh();
  await ask('<<1');
  await ask('<<2');
  expect(asked).toEqual([FIRST, FIRST]);
});

test('the second is asked when FHIRLab is down, which then rests for ten minutes', async () => {
  jest.useFakeTimers();
  const asked = server({ [FIRST]: down, [SECOND]: good });
  const ask = fresh();
  expect((await ask('<<1'))[0]!.label).toBe('Metformin');
  await ask('<<2');
  expect(asked).toEqual([FIRST, SECOND, SECOND]);
  jest.setSystemTime(Date.now() + 10 * 60_000 + 1);
  await ask('<<3');
  expect(asked).toEqual([FIRST, SECOND, SECOND, FIRST, SECOND]);
});

test('with both down it fails, and both are asked the next time', async () => {
  const asked = server({ [FIRST]: down, [SECOND]: down });
  const ask = fresh();
  await expect(ask('<<1')).rejects.toThrow('HTTP 503');
  await expect(ask('<<2')).rejects.toThrow('HTTP 503');
  expect(asked).toEqual([FIRST, SECOND, FIRST, SECOND]);
});
