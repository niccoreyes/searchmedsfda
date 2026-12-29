import { refreshDrugs } from '../../src/drugs/refresh';

test('phones ask the website of Rx Builder for a newer list', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ version: '1.0', count: 1 }) });
  await refreshDrugs('1.0');
  expect(jest.mocked(global.fetch).mock.calls[0]![0]).toBe('https://rxbuilder.vercel.app/drugs/latest.json');
});
