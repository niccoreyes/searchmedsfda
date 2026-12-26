import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { drugClient } from '../src/drugs/client';
import type { DrugListInfo } from '../src/drugs/client.types';
import { checkForNewerList, loadListFile, restoreShippedList, useDrugList } from '../src/drugs/list';

jest.mock('../src/drugs/client', () => ({
  drugClient: { refresh: jest.fn(), loadFile: jest.fn(), restoreShipped: jest.fn() },
}));

const client = jest.mocked(drugClient);
const shipped: DrugListInfo = { version: '2026.12.10', count: 65066, source: 'shipped' };
const mine: DrugListInfo = { version: 'file', count: 1, source: 'file', name: 'mine.csv' };

/** What the search and About say about the list. */
function shown() {
  const Show = () => JSON.stringify(useDrugList());
  return JSON.parse(renderToStaticMarkup(createElement(Show)).replaceAll('&quot;', '"')) as ReturnType<typeof useDrugList>;
}

/** A check whose answer, and whose word that a download has begun, come when told. */
function slowCheck() {
  let answer!: (value: Awaited<ReturnType<typeof drugClient.refresh>>) => void;
  let begins: (() => void) | undefined;
  client.refresh.mockImplementationOnce((_force, onDownload) => {
    begins = onDownload;
    return new Promise((resolve) => (answer = resolve));
  });
  const done = checkForNewerList();
  return { done, begins: () => begins!(), answer };
}

test.each(['failed', 'current'] as const)('a check that ends "%s" after a file was opened does not name the list from before', async (state) => {
  const check = slowCheck();
  expect(shown().refresh).toBe('checking');
  client.loadFile.mockResolvedValueOnce({ info: mine, kept: true });
  await loadListFile('mine.csv', '');
  check.begins();
  expect(shown()).toEqual({ info: mine, failed: false, refresh: 'idle' });
  check.answer({ state, info: shipped });
  expect(await check.done).toBe('idle');
  expect(shown()).toEqual({ info: mine, failed: false, refresh: 'idle' });
});

test('nor after the list of the app was put back', async () => {
  const check = slowCheck();
  client.restoreShipped.mockResolvedValueOnce(shipped);
  await restoreShippedList();
  check.answer({ state: 'failed', info: mine });
  await check.done;
  expect(shown()).toEqual({ info: shipped, failed: false, refresh: 'idle' });
});

test('a file that cannot be read leaves the check to finish', async () => {
  const check = slowCheck();
  client.loadFile.mockRejectedValueOnce(new Error('not a list'));
  await expect(loadListFile('list.txt', '')).rejects.toThrow('not a list');
  check.answer({ state: 'failed', info: shipped });
  expect(await check.done).toBe('failed');
  expect(shown()).toEqual({ info: shipped, failed: false, refresh: 'failed' });
});
