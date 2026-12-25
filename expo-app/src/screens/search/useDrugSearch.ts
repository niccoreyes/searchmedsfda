import { startTransition, useCallback, useEffect, useRef, useState } from 'react';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { checkForNewerList, loadDrugList, useDrugList } from '../../drugs/list';
import type { SearchOptions } from '../../drugs/query';
import { onListReady } from '../../marks';
import { useSearchOptions } from './options';

export interface Found {
  query: string;
  options: SearchOptions;
  /** The rows are those of every batch so far. */
  result: SearchResult;
}

/** How many drugs are drawn at a time. */
const BATCH = 50;

/** The text in the search box and what was found for it. */
export function useDrugSearch() {
  const { info } = useDrugList();
  const options = useSearchOptions();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>();
  const wanted = useRef({ query, options });
  const busy = useRef(false);
  /** The newest answer and what was asked for it. */
  const last = useRef<{ asked: typeof wanted.current; result: SearchResult }>(undefined);

  // Only the newest request is searched next; anything typed while one search runs is skipped.
  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let asked;
      do {
        asked = wanted.current;
        const before = last.current;
        // A newer drug list must not take away what the reader scrolled to.
        const again = before && before.asked.query === asked.query && before.asked.options === asked.options;
        const perPage = again ? Math.max(BATCH, Math.ceil(before.result.rows.length / BATCH) * BATCH) : BATCH;
        const result = await drugClient.search(asked.query, { ...asked.options, page: 1, perPage });
        last.current = { asked, result };
        const answer = { ...asked, result };
        // Drawing the results gives way to the next keystroke.
        if (asked === wanted.current) startTransition(() => setFound(answer));
      } while (asked !== wanted.current);
    } catch (error) {
      console.warn('The search failed.', error);
    } finally {
      busy.current = false;
    }
  }, []);

  /** Adds the next batch below, when the reader nears the end. */
  const more = useCallback(async () => {
    const before = last.current;
    if (busy.current || !before || before.result.rows.length >= before.result.total) return;
    const { asked, result } = before;
    busy.current = true;
    let next: SearchResult | undefined;
    try {
      next = await drugClient.search(asked.query, { ...asked.options, page: result.rows.length / BATCH + 1, perPage: BATCH });
    } catch (error) {
      console.warn('The next drugs could not be read.', error);
    } finally {
      busy.current = false;
    }
    // Something else was typed, or the list was replaced, in the meantime.
    if (asked !== wanted.current || (next && next.total !== result.total)) return run();
    if (!next) return;
    const joined = { ...next, rows: [...result.rows, ...next.rows] };
    last.current = { asked, result: joined };
    startTransition(() => setFound({ ...asked, result: joined }));
  }, [run]);

  useEffect(() => void loadDrugList(), []);

  useEffect(() => {
    wanted.current = { query, options };
    if (info) void run();
  }, [query, options, info, run]);

  const ready = info !== undefined;
  useEffect(() => {
    if (!ready) return;
    onListReady();
    void checkForNewerList();
  }, [ready]);

  return { query, search: setQuery, found, more };
}
