import { startTransition, useCallback, useEffect, useRef, useState } from 'react';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { checkForNewerList, loadDrugList, useDrugList } from '../../drugs/list';
import { onListReady } from '../../marks';
import { setSearchOptions, useSearchOptions } from './options';

export interface Found {
  query: string;
  result: SearchResult;
}

/** The text in the search box and what was found for it. */
export function useDrugSearch() {
  const { info } = useDrugList();
  const options = useSearchOptions();
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found>();
  const wanted = useRef({ query, options });
  const busy = useRef(false);

  // Only the newest request is searched next; anything typed while one search runs is skipped.
  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let asked;
      do {
        asked = wanted.current;
        const result = await drugClient.search(asked.query, asked.options);
        const answer = { query: asked.query, result };
        // Drawing the results gives way to the next keystroke.
        if (asked === wanted.current) startTransition(() => setFound(answer));
      } while (asked !== wanted.current);
    } catch (error) {
      console.warn('The search failed.', error);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => void loadDrugList(), []);

  useEffect(() => {
    wanted.current = { query, options };
    if (info) void run();
  }, [query, options, info, run]);

  const ready = info !== undefined;
  useEffect(() => {
    if (!ready) return;
    onListReady();
    // Leaves the first seconds to the person typing.
    const timer = setTimeout(() => void checkForNewerList(), 4000);
    return () => clearTimeout(timer);
  }, [ready]);

  const search = (text: string) => {
    setQuery(text);
    if (options.page !== 1) setSearchOptions({ page: 1 });
  };

  return { query, search, found };
}
