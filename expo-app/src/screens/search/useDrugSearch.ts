import { useCallback, useEffect, useRef, useState } from 'react';

import { drugClient } from '../../drugs/client';
import type { SearchResult } from '../../drugs/engine';
import { checkForNewerList, loadDrugList, useDrugList } from '../../drugs/list';
import { onListReady } from '../../marks';

/** The text in the search box and what was found for it. */
export function useDrugSearch() {
  const { info } = useDrugList();
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult>();
  const latest = useRef('');
  const busy = useRef(false);

  // Only the newest text is searched next; anything typed while one search runs is skipped.
  const run = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      let asked: string;
      do {
        asked = latest.current;
        const found = asked.trim() ? await drugClient.search(asked) : undefined;
        if (asked === latest.current) setResult(found);
      } while (asked !== latest.current);
    } finally {
      busy.current = false;
    }
  }, []);

  useEffect(() => void loadDrugList(), []);

  const version = info?.version;
  useEffect(() => {
    if (version) void run();
  }, [version, run]);

  const ready = version !== undefined;
  useEffect(() => {
    if (!ready) return;
    onListReady();
    // Leaves the first seconds to the person typing.
    const timer = setTimeout(checkForNewerList, 4000);
    return () => clearTimeout(timer);
  }, [ready]);

  const search = (text: string) => {
    setQuery(text);
    latest.current = text;
    if (ready) void run();
  };

  return { query, search, result };
}
