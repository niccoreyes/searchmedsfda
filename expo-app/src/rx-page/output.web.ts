import type { Prescription } from '../prescription';
import { PAGE_HEIGHT, PAGE_WIDTH, renderPages, sheetCss, sheets } from './render';

/** Letter paper is 8.5 inches, and a CSS inch is 96 pixels. */
const LETTER_WIDTH = 816;

export const canSharePdf = false;

/** Swaps the app for the prescription while printing. Phones print only the top page, not frames. */
export async function printPrescription(rx: Prescription): Promise<void> {
  const { css, pages } = renderPages(rx);
  const style = document.createElement('style');
  style.textContent = `${css}${sheetCss(LETTER_WIDTH)}
#rx-print{display:none}
@media print{html,body{height:auto!important;overflow:visible!important;margin:0}body>:not(#rx-print){display:none!important}#rx-print{display:block}}`;
  const holder = document.createElement('div');
  holder.id = 'rx-print';
  // The renderer escapes every value it is given.
  holder.innerHTML = sheets(pages);
  document.getElementById('rx-print')?.remove();
  document.head.append(style);
  document.body.append(holder);
  await document.fonts.load('900 94px "Rx Condensed"');
  // Phones return from print() before the sheet is drawn, so tidy up on the event or next print.
  window.addEventListener('afterprint', () => { style.remove(); holder.remove(); }, { once: true });
  window.print();
}

export interface PageImage {
  blob: Blob;
  width: number;
  height: number;
}

export async function renderPngs(rx: Prescription): Promise<PageImage[]> {
  const { css, pages } = renderPages(rx);
  const images: PageImage[] = [];
  for (const html of pages) images.push(await toPng(css, html));
  return images;
}

async function toPng(css: string, html: string): Promise<PageImage> {
  const body = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild!;
  const xhtml = new XMLSerializer().serializeToString(body);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH}" height="${PAGE_HEIGHT}"><foreignObject width="100%" height="100%"><style xmlns="http://www.w3.org/1999/xhtml">${css}</style>${xhtml}</foreignObject></svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const context = canvas.getContext('2d')!;
  const draw = () => {
    context.fillStyle = '#fff';
    context.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);
    context.drawImage(image, 0, 0);
  };
  draw();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not make the picture');
  return { blob, width: canvas.width, height: canvas.height };
}

export async function savePng(rx: Prescription): Promise<string> {
  const images = await renderPngs(rx);
  const name = `rx-${rx.patientName.trim().replace(/[^\p{L}\p{N}]+/gu, '_') || 'prescription'}-${rx.date}`;
  images.forEach(({ blob }, i) => {
    const link = document.createElement('a');
    link.download = `${name}${images.length > 1 ? `-${i + 1}` : ''}.png`;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  });
  return images.length > 1 ? `Saved ${images.length} pictures.` : 'Picture saved.';
}

export async function sharePdf(): Promise<string> {
  throw new Error('Use Print and choose Save as PDF.');
}
