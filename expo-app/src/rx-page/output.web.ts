import type { Prescription } from '../prescription';
import { pagePicture } from './draw';
import { loadPages } from './loadPages';
import { fileNames } from './names';
import { preparePrint } from './printSheets';

/** Browsers make a PDF from their print window. */
export const canSharePdf = false;

export async function printPrescription(rx: Prescription): Promise<void> {
  preparePrint(await loadPages(rx));
  // A picture of a signature is decoded before the print window takes its copy.
  await Promise.all(
    Array.from(document.querySelectorAll('#rx-print image'), async (image) => {
      const copy = new Image();
      copy.src = image.getAttribute('href')!;
      await copy.decode();
    }),
  ).catch(() => {
    throw new Error('The signature could not be loaded, so nothing was printed. Please try again.');
  });
  window.print();
}

/** Every page is made before any is saved, so a failure saves nothing. */
export async function makePictures(rx: Prescription): Promise<Blob[]> {
  const { pages, ink } = await loadPages(rx);
  const pictures: Blob[] = [];
  for (const page of pages) pictures.push(await pagePicture(page, ink));
  return pictures;
}

export async function savePictures(rx: Prescription): Promise<string> {
  const pictures = await makePictures(rx);
  const names = fileNames(rx, pictures.length, 'png');
  for (const [i, picture] of pictures.entries()) {
    // Browsers drop downloads that follow each other too closely.
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 500));
    const link = document.createElement('a');
    link.download = names[i]!;
    link.href = URL.createObjectURL(picture);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return pictures.length > 1 ? `${pictures.length} pictures saved.` : 'Picture saved.';
}

export async function sharePdf(): Promise<string> {
  throw new Error('Use Print and choose Save as PDF.');
}
