import type { Prescription } from '../prescription';
import { FONT_FILES } from './fonts';
import { addFonts, finishPages, type FinishedPages } from './pages';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Mobile connections drop requests, so each file is tried a few times. */
async function download(url: string): Promise<ArrayBuffer> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.arrayBuffer();
    } catch (error) {
      if (attempt === 3) throw error;
      await wait(250 * 2 ** attempt);
    }
  }
}

let fonts: Promise<void> | undefined;

export function loadFonts(): Promise<void> {
  fonts ??= Promise.all(FONT_FILES.map(async (font) => ({ ...font, bytes: await download(font.file as string) })))
    .then(addFonts)
    .catch(() => {
      fonts = undefined;
      throw new Error('The fonts of the page could not load. Check your connection and try again.');
    });
  return fonts;
}

export async function loadPages(rx: Prescription): Promise<FinishedPages> {
  await loadFonts();
  return finishPages(rx);
}
