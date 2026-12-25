import { useEffect } from 'react';

import { form, refreshDate, useForm } from '../form';
import type { PageKind } from '../prescription';
import { isLockedAway } from '../store/keeping.web';

/**
 * While the form is on screen, the browser's own Print command (Ctrl+P, Cmd+P or its menu) prints the
 * page and not the app. The browser does not wait, so fonts and signature are made ready before.
 */
export function usePrintCommand(kind: PageKind): void {
  const signature = useForm((rx) => rx.signature);
  useEffect(() => {
    let current = true;
    let undo: (() => void) | undefined;
    let print = () => {};
    const onPrint = () => {
      undo?.();
      undo = undefined;
      print();
    };
    addEventListener('beforeprint', onPrint);
    Promise.all([import('./loadPages'), import('./pages'), import('./printSheets')])
      .then(async ([{ loadPages }, { finishPagesNow }, { preparePrint }]) => {
        await loadPages({ ...form.get(), kind });
        if (!current) return;
        print = () => {
          if (isLockedAway()) return;
          refreshDate();
          const finished = finishPagesNow({ ...form.get(), kind });
          if (finished) undo = preparePrint(finished);
        };
      })
      .catch((error: Error) => console.warn('The Print command will print the screen.', error));
    return () => {
      current = false;
      removeEventListener('beforeprint', onPrint);
      undo?.();
    };
  }, [signature, kind]);
}
