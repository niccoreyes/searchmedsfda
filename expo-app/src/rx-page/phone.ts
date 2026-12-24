/**
 * The part that runs inside the web view on phones, so that they use the same code as browsers for
 * the page and for photos of a signature. `npm run data` packs it into `phone.generated.ts`.
 */
import type { Prescription } from '../prescription';
import { findInk } from '../signature/photo';
import { PAGE_CSS, pagePicture, pageSvg, printCss, sheetFor } from './draw';
import { addFonts, finishPages, type FinishedPages } from './pages';

export interface PhoneFont {
  family: string;
  weight: string;
  range: string;
  base64: string;
}

export type PhoneRequest =
  /** Shows the pages; answers how many there are. */
  | { type: 'show'; rx: Prescription }
  /** Answers one page as a base64 PNG. */
  | { type: 'picture'; rx: Prescription; page: number }
  /** Answers a document for the phone's print service. Its sheets fill the paper, whose width in pixels differs per phone. */
  | { type: 'document'; rx: Prescription }
  /** Answers the ink of a photo as a PNG data address, or null. */
  | { type: 'photo'; source: string };

declare global {
  interface Window {
    ReactNativeWebView: { postMessage(message: string): void };
    rxAsk(id: number, request: PhoneRequest): void;
    rxFonts?: PhoneFont[];
  }
}

document.head.append(Object.assign(document.createElement('style'), { textContent: PAGE_CSS }));

const fonts = window.rxFonts ?? [];
const fontsReady = addFonts(
  fonts.map((font) => ({ ...font, bytes: Uint8Array.from(atob(font.base64), (c) => c.charCodeAt(0)).buffer })),
);

let last: { key: string; finished: Promise<FinishedPages> } | undefined;
async function finished(rx: Prescription): Promise<FinishedPages> {
  await fontsReady;
  const key = JSON.stringify(rx);
  if (last?.key !== key) last = { key, finished: finishPages(rx) };
  return last.finished;
}

const readAsBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]!);
    reader.onerror = () => reject(new Error('The picture could not be made. Please try again.'));
    reader.readAsDataURL(blob);
  });

async function answer(request: PhoneRequest): Promise<unknown> {
  if (request.type === 'photo') return (await findInk(request.source))?.url ?? null;
  const { pages, ink } = await finished(request.rx);
  switch (request.type) {
    case 'show':
      document.body.replaceChildren(...pages.map((page) => pageSvg(page, ink)));
      return pages.length;
    case 'picture':
      return readAsBase64(await pagePicture(pages[request.page]!, ink));
    case 'document': {
      const faces = fonts.map(
        ({ family, weight, range, base64 }) =>
          `@font-face{font-family:"${family}";font-weight:${weight};unicode-range:${range};font-display:block;src:url(data:font/woff2;base64,${base64}) format("woff2")}`,
      );
      const sheets = pages.map((page) => new XMLSerializer().serializeToString(sheetFor(pageSvg(page, ink))));
      return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<style>${faces.join('')}html,body{margin:0}${PAGE_CSS}${printCss('100%')}</style></head><body>${sheets.join('')}</body></html>`;
    }
  }
}

window.rxAsk = (id, request) => {
  answer(request).then(
    (value) => window.ReactNativeWebView.postMessage(JSON.stringify({ id, value })),
    (error: Error) => window.ReactNativeWebView.postMessage(JSON.stringify({ id, error: error.message })),
  );
};
window.ReactNativeWebView.postMessage(JSON.stringify({ ready: true }));
