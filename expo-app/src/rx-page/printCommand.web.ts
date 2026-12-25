import { useEffect } from 'react';

import { form, useForm } from '../form';

/**
 * While the form is on screen, the browser's own Print command (Ctrl+P, Cmd+P or its menu) prints the
 * prescription and not the app. The browser does not wait, so fonts and signature are made ready before.
 */
export function usePrintCommand(): void {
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
        await loadPages(form.get());
        if (!current) return;
        print = () => {
          const finished = finishPagesNow(form.get());
          if (finished) undo = preparePrint(finished);
        };
      })
      .catch((error: Error) => console.warn('The Print command will print the screen.', error));
    return () => {
      current = false;
      removeEventListener('beforeprint', onPrint);
      undo?.();
    };
  }, [signature]);
}
