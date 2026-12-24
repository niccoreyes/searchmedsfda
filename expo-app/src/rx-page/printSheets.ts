import { PAGE_CSS, pageSvg, printCss, sheetFor } from './draw';
import type { FinishedPages } from './pages';

/** Keeps the sheets ready beside the app, so that printing shows them in place of the app. */
export function preparePrint({ pages, ink }: FinishedPages): () => void {
  const style = document.createElement('style');
  style.textContent = `${PAGE_CSS}${printCss('8.5in')}
#rx-print{display:none}
@media print{html,body{height:auto!important;overflow:visible!important;margin:0;background:#fff!important}body>:not(#rx-print){display:none!important}#rx-print{display:block}}`;
  const holder = document.createElement('div');
  holder.id = 'rx-print';
  holder.append(style, ...pages.map((page) => sheetFor(pageSvg(page, ink))));
  document.getElementById('rx-print')?.remove();
  document.body.append(holder);
  return () => holder.remove();
}
